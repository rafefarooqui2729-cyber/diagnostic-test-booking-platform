# Supabase Free + Render Free deployment (₹0 target)

## Architecture

```
Browser ──HTTPS──► Render Free Web Service (Next.js 16 standalone, Node 22 LTS)
                      ├─ Supabase PostgreSQL (DATABASE_URL, SSL)
                      └─ Supabase Storage private bucket "diagnostic-private-files"
                         (server-side service-role client; only AES-256-GCM ciphertext stored)
```

`STORAGE_DRIVER=supabase` selects the Supabase adapter; `STORAGE_DRIVER=local` (default) preserves the original encrypted local-disk adapter for local development and Docker Compose. Both adapters use the **same AES-256-GCM format, `FILE_ENCRYPTION_KEY`, opaque keys (`prescriptions/<uuid>.bin`, `reports/<uuid>.bin`)**, so existing document IDs and DB references stay valid when migrating storage.

Files are **never** served from public bucket URLs. They are downloaded with the server-side service-role key, decrypted, and returned by `/api/v1/prescriptions/[id]/file` and `/api/v1/orders/[id]/report` only after authentication and ownership/status checks, with `Cache-Control: private, no-store`, `nosniff`, and sandbox CSP.

## Exact Supabase settings required

See the dedicated step-by-step guide in [`docs/SUPABASE_SETUP.md`](./SUPABASE_SETUP.md). Summary:

1. **PostgreSQL connection string** – Supabase Dashboard → *Project Settings → Database → Connection string*:
   - **Recommended for Render Free (IPv4-compatible):** **Session pooler** (`aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require`). Newer Supabase direct hosts (`db.<project-ref>.supabase.co`) are IPv6-only without the paid IPv4 add-on.
   - **Transaction pooler** (`...:6543/postgres?pgbouncer=true&sslmode=require`) also works. `deploy/migrate.mjs` uses a transaction-scoped advisory lock, so it is safe with poolers.
   - Never put this string in the repository; set it as a Render secret env var.
2. **Private Storage bucket** – Supabase Dashboard → *Storage*:
   - Bucket name: `diagnostic-private-files` (already created)
   - **Private** (not public; no public URLs; no public `storage.objects` policies)
   - File size limit: at least 5 MB (`MAX_UPLOAD_MB=5`)
   - Allowed MIME types: `application/octet-stream` (the app uploads ciphertext only; original PDF/JPG/PNG bytes never leave the server unencrypted)
3. **Service-role / Secret key** – *Project Settings → API Keys*:
   - Supports **both** the newer **`sb_secret_...`** secret API key and the legacy JWT **`service_role`** key (`eyJ...`). For `sb_secret_...`, `src/server/supabase.ts` sends the key ONLY in `apikey` (never as `Authorization: Bearer`) for Storage compatibility; `sb_publishable_...` keys are rejected (`503`).
   - Server-side only; set as `SUPABASE_SERVICE_ROLE_KEY` in Render dashboard secrets.
   - Never prefix with `NEXT_PUBLIC_`, never import `src/server/supabase.ts` in client components, never log it.
   - `SUPABASE_URL` = bare *Project URL* (`https://<project-ref>.supabase.co` — **no** `/rest/v1`, `/storage/v1`, or trailing paths; HTTPS is enforced in production).
4. **Optional SMTP & Demo Verification** – configure `SMTP_*` with any provider if real verification/reset emails are needed. Without SMTP, no emails are sent and registration/dashboard honestly report that email delivery is unavailable. Leave `ALLOW_DEMO_EMAIL_VERIFICATION=false` in strict production (admins can manually verify users in **Admin → Users**); set `ALLOW_DEMO_EMAIL_VERIFICATION=true` only on an intentional no-SMTP portfolio demo with fictional accounts.
5. **Razorpay** – leave all `RAZORPAY_*` blank (online payment disabled; cash/pay-at-lab work).

## Database migration (to Supabase)

From a local checkout with `DATABASE_URL` temporarily pointing at Supabase (or via Render Shell):

```bash
DATABASE_URL="<supabase-connection-uri>" npm run db:migrate
```

`npm run db:migrate` automatically loads `.env` only if present, so it works both locally and in Render Shell (where no `.env` exists). It applies `drizzle/0000_*.sql` once, tracked in `schema_migrations` (transaction-scoped advisory lock; safe with Supabase poolers). Alternatively `DATABASE_URL="..." npm run db:push` works with a direct/session connection. The migration uses only standard PostgreSQL features (`gen_random_uuid()`, enums, indexes, partial unique index) supported by Supabase.

## Render Free deployment steps

`render.yaml` is a Blueprint for a **Free** Node Web Service (no paid disk needed). If you instead create a **Web Service** manually in Render Dashboard, Render auto-detects `Dockerfile` (both **Node** and **Docker** runtimes build cleanly with **no build-time secrets**).

> **Important (Docker runtime):** When Render runs `Dockerfile`, `deploy/entrypoint.sh` automatically executes `node /app/deploy/migrate.mjs` on startup before launching Next.js. Therefore `DATABASE_URL` must be set to a valid Supabase **Session Pooler** URI before the service can become healthy. Set `RUN_MIGRATIONS_ON_START=false` only if you want to skip startup migrations.

1. Push this project to GitHub/GitLab (ensure `.env` is not committed; it is git-ignored).
2. Render Dashboard → **New → Blueprint** → connect the repository. Render reads `render.yaml`:
   - Runtime: Node (`NODE_VERSION=22.19.0`), plan: **Free**
   - Build: `npm ci && npm run build` (postbuild copies `.next/static` and `public` if present into standalone output)
   - Start: `npm run start` (`node .next/standalone/server.js`)
   - Health check: `/api/health`
   - Fixed env: `NODE_ENV=production`, `PORT=3000`, `HOSTNAME=0.0.0.0`, `DATABASE_POOL_MAX=5`, `MAX_UPLOAD_MB=5`, `COOKIE_SECURE=true`, `STORAGE_DRIVER=supabase`, `SUPABASE_STORAGE_BUCKET=diagnostic-private-files`, `ALLOW_DEMO_SEED=false`, `ALLOW_DEMO_LOGIN=false`, `DEV_EMAIL_PREVIEW=false`
3. In Render → *Environment*, set these **secret** variables (never in `render.yaml`):
   - `APP_URL` = `https://<your-service>.onrender.com`
   - `DATABASE_URL` = Supabase Session pooler URI with `?sslmode=require`
   - `JWT_SECRET` = independent 32-byte random hex (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - `FILE_ENCRYPTION_KEY` = **another** independent 32-byte random hex (required in production — no fallback to `JWT_SECRET`; back it up separately because encrypted files are unreadable without it)
   - `SUPABASE_URL` = Supabase Project URL (`https://...`)
   - `SUPABASE_SERVICE_ROLE_KEY` = Supabase service-role key
4. Run the migration once against Supabase (see above).
5. Create the **first real super admin** (no demo accounts) using Render Shell (or local with Supabase `DATABASE_URL`):
   ```bash
   ADMIN_NAME="Staging Owner" ADMIN_EMAIL="owner@your-domain.example" \
   ADMIN_PASSWORD="<strong-unique-password>" CONFIRM_ADMIN_CREATE=true \
   npm run admin:create
   ```
   Locally it reads `.env`; on Render Shell it uses the service environment (no `.env` file needed). The password is never logged.
6. Sign in at `https://<your-service>.onrender.com/login` as that super admin, then create staff/admin accounts in **Admin → Users & Roles** and configure lab settings, service areas, slots and catalog.
7. Verify the live site (see `deploy/verify-staging.mjs` for full workflow verification):
   - `GET /api/health` → `{"ok":true}`
   - Login as `patient@example.com` / `Demo@12345` must return **403** (demo accounts blocked).
   - Register a fresh patient, upload a synthetic PDF, verify the object in `diagnostic-private-files` is not publicly readable, then run quotation/booking/report workflow and check unauthorized users get 404/403.

### Environment variable names (no values)

| Name | Where set | Purpose |
|---|---|---|
| `NODE_ENV` | render.yaml | `production` |
| `PORT` | render.yaml | `3000` |
| `HOSTNAME` | render.yaml | `0.0.0.0` (ensures standalone server accepts Render health checks) |
| `DATABASE_POOL_MAX` | render.yaml | `5` (safe for Render Free + Supabase Free) |
| `MAX_UPLOAD_MB` | render.yaml | `5` |
| `COOKIE_SECURE` | render.yaml | `true` (Secure flag on `dx_session`) |
| `STORAGE_DRIVER` | render.yaml | `supabase` |
| `SUPABASE_STORAGE_BUCKET` | render.yaml | `diagnostic-private-files` |
| `ALLOW_DEMO_SEED` / `ALLOW_DEMO_LOGIN` | render.yaml | both `false` on public deployment |
| `DEV_EMAIL_PREVIEW` | render.yaml | `false` |
| `APP_URL` | Render secret | Public HTTPS origin for email links |
| `DATABASE_URL` | Render secret | Supabase PostgreSQL Session pooler URI (`sslmode=require`) |
| `JWT_SECRET` | Render secret | ≥32-char session signing secret |
| `FILE_ENCRYPTION_KEY` | Render secret | Dedicated ≥32-char AES-256-GCM file encryption key |
| `SUPABASE_URL` | Render secret | Supabase project URL (`https://...`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Render secret | Server-only Storage admin key |
| `DATABASE_SSL` | Optional | `true` if provider needs TLS without `sslmode` |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | Optional | `true` (default); only set `false` if required by a provider CA |
| `SMTP_*` | Optional | Email delivery (blank = no email sent) |
| `RAZORPAY_*` | Optional | Leave blank (online payment disabled) |

## Free tier limitations

- **Render Free:** 750 free instance hours/month (shared across free services in the Hobby workspace), spins down after **15 minutes** of inactivity (cold start ~1 minute), **512 MB RAM**, fractional shared CPU, **ephemeral filesystem** (fine because Supabase holds files + DB; no persistent disk), up to 2 custom domains with free auto-TLS (we use the default `*.onrender.com` URL at ₹0), **no credit card required**, in-memory per-process rate limiter.
  - Note: Render Free PostgreSQL databases expire after 30 days — that is why we use **Supabase Free** instead.
- **Supabase Free:** **500 MB** database (shared Nano compute, ~0.5 GB RAM), **1 GB** file storage (**50 MB** max per file; app enforces 5 MB), **10 GB egress** (5 GB uncached + 5 GB cached), **no automatic backups / no PITR** (run manual `pg_dump` + storage export), project **paused after 7 days** of low/zero activity (restorable from dashboard), **no credit card required**. Never store real patient data on free tier.
- No SMTP / Razorpay configured or live-tested; no regulatory compliance claimed.

## Backup and restore (Supabase)

1. **Database:** `pg_dump "$DATABASE_URL" -Fc -f backup-$(date +%F).dump` (or Supabase Dashboard → Database → Backups). Restore with `pg_restore --clean --if-exists --dbname="$DATABASE_URL" backup-YYYY-MM-DD.dump`.
2. **Encrypted files:** export objects from bucket `diagnostic-private-files` (Supabase Dashboard → Storage → download, or `supabase storage pull` / S3-compatible bulk export). Objects are ciphertext; restore to the same paths (`prescriptions/<uuid>.bin`, `reports/<uuid>.bin`).
3. **Key:** back up `FILE_ENCRYPTION_KEY` separately; without it, restored files cannot be decrypted.
4. Verify counts: `select count(*) from prescriptions;` should match the number of objects under `prescriptions/`, and `select count(*) from orders where report_key is not null;` should match objects under `reports/`. See `docs/BACKUP_RESTORE.md`.
