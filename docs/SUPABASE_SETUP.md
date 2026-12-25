# Supabase Setup Guide (PostgreSQL + Private Encrypted Storage)

This guide covers configuring the **Supabase Free** project (`diagnostic-private-files` bucket + PostgreSQL) for the Diagnostic Test Booking Platform at **₹0/month**.

> **Important:** Use **fictional/synthetic demo data only** on free-tier hosting. Never upload real patient prescriptions or diagnostic reports to a free-tier portfolio/staging deployment.

---

## 1. Create / verify the Supabase project

1. Sign in to [supabase.com](https://supabase.com) (no credit card required for the Free plan).
2. Use your existing project (choose the region closest to your Render service region for lower latency, e.g., Singapore or Mumbai if available).
3. Record your **Project URL** from *Project Settings → API* (format: `https://<project-ref>.supabase.co`).

---

## 2. Obtain the PostgreSQL connection string (`DATABASE_URL`)

Go to *Project Settings → Database → Connection string* (or click **Connect** in the top bar):

| Use case | Recommended mode | Format |
|---|---|---|
| **Running migrations** (`npm run db:migrate` / `npm run db:push`) | **Direct connection** (`URI`) | `postgresql://postgres:<PASSWORD>@db.<project-ref>.supabase.co:5432/postgres?sslmode=require` |
| **App runtime on Render Free** | **Session pooler** (IPv4-compatible! Recommended for Render Free) | `postgresql://postgres.<project-ref>:<PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require` |
| **High-concurrency / serverless** | **Transaction pooler** | `postgresql://postgres.<project-ref>:<PASSWORD>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require` |

> **IPv4 tip for Render Free:** Supabase's *Direct connection* (`db.<project-ref>.supabase.co`) is IPv6-only on newer projects unless you purchase the IPv4 add-on (paid). **Use the free Session pooler (`pooler.supabase.com:5432`) for Render Free** (and for migrations if your local ISP lacks IPv6). `deploy/migrate.mjs` uses a transaction-scoped advisory lock (`pg_advisory_xact_lock`), so it works safely through both Session and Transaction poolers.

- If your database password contains special URL characters (`@`, `#`, `:`, `/`, `?`, `%`), **URL-encode** them in `DATABASE_URL`.
- Never commit `DATABASE_URL` or your database password to GitHub.
- The app defaults to `DATABASE_POOL_MAX=5` on Render Free (`render.yaml`) and honors `?sslmode=require` automatically. Keep `DATABASE_SSL_REJECT_UNAUTHORIZED=true` unless your environment explicitly requires a custom CA workaround.

---

## 3. Configure the private Storage bucket

Go to *Storage* in the Supabase Dashboard and verify your bucket:

- **Bucket name:** `diagnostic-private-files`
- **Public bucket:** **OFF (Private)** — *never* make this bucket public.
- **File size limit:** at least `5 MB` (matches `MAX_UPLOAD_MB=5`; Supabase Free allows up to 50 MB per file).
- **Allowed MIME types:** `application/octet-stream` (or leave unrestricted). The server encrypts every JPG/PNG/PDF with **AES-256-GCM** before uploading, so only opaque ciphertext (`application/octet-stream`) ever leaves the server.
- **Policies (RLS):** Leave **no public `SELECT` / `INSERT` / `UPDATE` / `DELETE` policies** on `storage.objects` for `diagnostic-private-files`. All uploads and downloads go exclusively through our authenticated Next.js server routes using the server-side `SUPABASE_SERVICE_ROLE_KEY`, which bypasses RLS safely on the backend.

### How encryption & access work

1. Patient/admin uploads a file → server validates extension, MIME, size, and magic bytes (`validateUpload`).
2. Server encrypts the bytes with **AES-256-GCM** (`FILE_ENCRYPTION_KEY`) and computes `file_sha256`.
3. Server uploads ciphertext to `diagnostic-private-files` under an opaque key: `prescriptions/<uuid>.bin` or `reports/<uuid>.bin`.
4. To view/download, our API routes (`/api/v1/prescriptions/[id]/file`, `/api/v1/orders/[id]/report`) verify session auth, role, ownership/release status, download the ciphertext via the service-role client, decrypt in memory, verify SHA-256 integrity (prescriptions), audit-log access, and stream the file with `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, and sandbox `Content-Security-Policy`.
5. No public or signed browser URLs are ever generated.

---

## 4. Obtain the server-side API credentials

Go to *Project Settings → API* (or *API Keys*):

- **`SUPABASE_URL`** — **bare** Project URL (`https://<project-ref>.supabase.co`). Must start with `https://` in production.
  - **Do NOT include** `/rest/v1`, `/storage/v1`, or `/auth/v1`. Including `/rest/v1` routes Storage uploads to PostgREST (`PGRST125`). (The server now normalizes accidental Supabase service path suffixes to the project origin and logs a warning, but you should still store the clean base URL.)
- **`SUPABASE_SERVICE_ROLE_KEY`** — supports **both** the newer **`sb_secret_...`** secret API key and the legacy JWT **`service_role`** key (`eyJ...`).
  - When `sb_secret_...` is used, `src/server/supabase.ts` automatically sends it **only** in the `apikey` header (never as `Authorization: Bearer sb_secret_...`), fixing compatibility with Supabase Storage.
  - `sb_publishable_...` / `anon` keys are **explicitly rejected** (`503`) because private bucket writes require a server-side secret key.
  - **Server-only!** Set it only in Render's Environment Variables dashboard (or your untracked local `.env`).
  - **Never** prefix with `NEXT_PUBLIC_`.
  - **Never** commit it to Git or expose it to client components or logs.
- **`SUPABASE_STORAGE_BUCKET`** — `diagnostic-private-files`.
- **`STORAGE_DRIVER`** — `supabase` on Render; keep `local` for local development.
- **Email verification without SMTP:** Leave `ALLOW_DEMO_EMAIL_VERIFICATION=false` in strict production (admins can manually verify accounts in **Admin → Users**). For an intentional no-SMTP portfolio demo using fictional accounts only, you may set `ALLOW_DEMO_EMAIL_VERIFICATION=true` — signed-in users then get a **Verify for demo** button on their dashboard (audited; disabled automatically if SMTP is configured). Keep `ALLOW_DEMO_LOGIN=false` and `ALLOW_DEMO_SEED=false`.

---

## 5. Run database migrations safely

The Drizzle schema lives in `src/db/schema.ts`, and versioned SQL migrations live in `drizzle/` (`0000_acoustic_sage.sql`).

From your local terminal (with Node.js installed and `DATABASE_URL` pointing to your Supabase URI — **never** paste the password into git-tracked files):

```powershell
# Windows PowerShell
$env:DATABASE_URL="postgresql://postgres.<project-ref>:<ENCODED_PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require"
npm run db:migrate
```

```bash
# macOS / Linux / Render Shell
DATABASE_URL="postgresql://postgres.<project-ref>:<ENCODED_PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require" npm run db:migrate
```

Expected output:

```
[migrate] applied 0000_acoustic_sage
[migrate] done (1 applied, 0 already current)
```

Running `npm run db:migrate` again is safe and idempotent (`0 applied, 1 already current`).

---

## 6. Create the first real Super Admin (no demo accounts)

Never seed demo accounts on a public deployment. Provision your first admin directly:

```powershell
# Windows PowerShell (with $env:DATABASE_URL set to Supabase)
$env:ADMIN_NAME="Your Name"
$env:ADMIN_EMAIL="you@example.com"
$env:ADMIN_PASSWORD="<Strong!Unique10+Password>"
$env:CONFIRM_ADMIN_CREATE="true"
npm run admin:create
```

```bash
# macOS / Linux / Render Shell
ADMIN_NAME="Your Name" ADMIN_EMAIL="you@example.com" \
ADMIN_PASSWORD="<Strong!Unique10+Password>" CONFIRM_ADMIN_CREATE=true \
npm run admin:create
```

> **Note:** Both `npm run db:migrate` and `npm run admin:create` automatically read `.env` if present (locally) and also work without a `.env` file (on Render Shell).

---

## 7. Optional: Verify database tables & RLS

In Supabase Dashboard → *Table Editor* (or *SQL Editor*):

- Confirm tables exist: `users`, `sessions`, `auth_tokens`, `addresses`, `categories`, `tests`, `packages`, `package_tests`, `cart_items`, `prescriptions`, `quotes`, `quote_items`, `slots`, `service_areas`, `settings`, `orders`, `order_items`, `order_status_history`, `payments`, `webhook_events`, `invoices`, `notifications`, `support_tickets`, `audit_logs`, `schema_migrations`.
- **Supabase Security Advisor note:** Because this app connects via server-side PostgreSQL (`DATABASE_URL`) rather than the Supabase Data API (PostgREST), you can either enable RLS with no public policies on all tables (recommended defense-in-depth so the `anon` key cannot read anything via REST) or disable the Data API in *Project Settings → Data API*. The server connection (`postgres` role) continues to work identically.

---

## 8. Supabase Free Plan limits (verified)

| Resource | Free Tier Allowance | What happens if exceeded |
|---|---|---|
| **Database size** | **500 MB** (shared Nano compute, ~0.5 GB RAM) | Writes are restricted/rejected until space is freed or upgraded |
| **File Storage** | **1 GB** total | Uploads fail until files are deleted or upgraded |
| **Max single file** | **50 MB** (app enforces `MAX_UPLOAD_MB=5`) | Larger uploads rejected |
| **Egress (bandwidth)** | **5 GB uncached + 5 GB cached (10 GB total)** | Requests throttled/blocked until next cycle or upgrade |
| **Automatic backups** | **None** (no daily backups or PITR on Free) | Use manual `pg_dump` + storage export (see `docs/BACKUP_RESTORE.md`) |
| **Project pausing** | Paused after **7 days** of low/zero activity | App goes offline; data is preserved and can be restored from dashboard |
| **Credit card required** | **No** | No surprise charges |

---

## 9. Troubleshooting

- **`ENETUNREACH` or IPv6 timeout on Render:** Switch `DATABASE_URL` from the direct host (`db.<ref>.supabase.co`) to the **Session pooler** (`aws-0-<region>.pooler.supabase.com:5432`).
- **`503 Private document storage is not configured`:** Check `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_STORAGE_BUCKET` are set in Render.
- **`503 Private document storage requires HTTPS in production`:** Ensure `SUPABASE_URL` starts with `https://`.
- **`502 Document storage is temporarily unavailable`:** Check Render logs for `[storage:supabase] ... (status=...)`. Common causes: wrong bucket name, anon key used instead of service_role key, or bucket MIME restriction blocking `application/octet-stream`.
- **`FILE_ENCRYPTION_KEY (min 32 characters) must be set`:** Production requires a dedicated `FILE_ENCRYPTION_KEY` (it does **not** fall back to `JWT_SECRET`).
- **Database connection fails after 7 days idle:** Open the Supabase Dashboard and click **Restore project** to unpause it.
