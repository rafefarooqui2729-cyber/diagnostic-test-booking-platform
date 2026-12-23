# Deployment guide

## Deployment status

**Prepared, NOT deployed.** Target: **Supabase Free + Render Free (₹0)**, implemented via `STORAGE_DRIVER=supabase`, `render.yaml` (Node Free), and Supabase private bucket `diagnostic-private-files`. Deployment awaits your Supabase connection/keys and Render account; no live URL exists yet.

> `LIVE STAGING URL: (not yet deployed)`

**Primary runbook:** `docs/SUPABASE_SETUP.md` + `docs/SUPABASE_RENDER.md` (exact Supabase settings, Render env vars, migrations, first super admin, free-tier limits, backup/restore). Alternative self-hosted runbooks below remain supported: `docs/ORACLE_ALWAYS_FREE.md` (Oracle Always Free ARM64 + Docker Compose + local encrypted disk) and `docker-compose.yml`.

## Hosting architecture selection

The application supports two `StorageProvider` adapters selected by `STORAGE_DRIVER`:

- **`STORAGE_DRIVER=supabase` (Target ₹0 cloud architecture):** stores AES-256-GCM encrypted objects in the private Supabase Storage bucket `diagnostic-private-files` via the server-side service-role client. No persistent disk is needed on Render Free, and no public bucket URLs are ever exposed.
- **`STORAGE_DRIVER=local` (Local dev & Docker/VPS default):** stores AES-256-GCM encrypted files on local disk (`STORAGE_DIR`), outside `public/`, and streams them only after authorisation.

> **Vercel is intentionally NOT used** for the `local` adapter because serverless filesystems are ephemeral. For the **₹0 free portfolio demo**, the selected architecture is:

```
Browser ──HTTPS──► Render Free Web Service (Next.js 16 standalone, Node 22 LTS, 512 MB RAM)
                      ├─ Supabase Free PostgreSQL (Session pooler DATABASE_URL, SSL)
                      └─ Supabase Free Storage (private bucket diagnostic-private-files, AES-256-GCM ciphertext)
```

For self-hosted VPS deployments, the single-node container stack remains available:

```
DNS (A/AAAA) ──► Caddy 2 (auto TLS, hardened reverse proxy, overwrites X-Forwarded-*)
                      └──► Next.js 16 standalone container (Node 22 LTS, non-root)
                              ├──► PostgreSQL 17 container (private network, named volume)
                              └──► /app/storage (private named volume, mode 0700, never published)
```

Files provided:
- `Dockerfile` – multi-stage build → `.next/standalone`, production deps only (no `tsx`, no seed scripts), non-root `appuser`, healthcheck.
- `docker-compose.yml` – app + PostgreSQL + Caddy with named volumes and internal/edge networks.
- `deploy/Caddyfile` – automatic Let's Encrypt HTTPS and strict `Host` / `X-Forwarded-For` / `X-Forwarded-Host` overrides.
- `deploy/migrate.mjs` + `deploy/entrypoint.sh` – versioned Drizzle SQL migrations from `drizzle/` applied automatically on container start with an advisory lock.
- `drizzle/0000_*.sql` + `drizzle/meta/_journal.json` – generated schema migration.
- `deploy/staging.env.example` – secret-free staging environment template.
- `render.yaml` – optional managed Blueprint alternative.
- `deploy/verify-staging.mjs` – automated live staging verification (registration, login, upload, quote, booking, staff collection, report release, payment, invoice, IDOR, persistence).

## Hosting options and current costs (2026)

| Option | Type | Approx. cost | Notes |
|---|---|---|---|
| **Render Free + Supabase Free (selected ₹0 target)** | Free Node Web Service + 500 MB Postgres + 1 GB private Storage | **₹0 / $0** (no card required) | Spins down after 15 min idle (~60s wake); Supabase pauses after 7 days inactivity; no auto backups on Free |
| Hetzner CX22 + Docker Compose | Single VPS (2 vCPU, 4 GB RAM, 40 GB NVMe, 20 TB traffic) | ~€4.49 / $5 per month | Always-on; full control of private volumes, PostgreSQL and Caddy HTTPS; no free tier |
| Oracle Cloud Always Free (Ampere A1, ARM) | Free VM + 200 GB block volume | $0 (Always Free) | Always-on free alternative, but requires account approval and ARM capacity |
| Render Paid Blueprint | Paid Web Service + Managed PostgreSQL + persistent disk | ~$14.50+ / month | Not needed when using Supabase Storage; paid only if you need always-on/auto-backups |
| Railway (Hobby) | Usage-billed containers + Postgres + volume | ~$10–15 / month | Paid only |
| Fly.io | Single VM + volume + Postgres | ~$12+ / month | Paid only |

Recommendation for a **₹0 portfolio demo**: **Render Free + Supabase Free** (`render.yaml`, `STORAGE_DRIVER=supabase`, `docs/SUPABASE_RENDER.md`). For an always-on deployment later, use **Hetzner CX22** or **Oracle Always Free**.

## Exact staging deployment steps (Hetzner / any VPS with Docker)

1. **Provision server and DNS.** Create the VPS, point `demo.your-domain.example` A/AAAA records at its IP, open ports 22, 80, 443 (and disable password SSH; use keys). Install Docker Engine + Compose plugin.

2. **Prepare secrets on the host (never commit `.env`):**
   ```bash
   cd /opt/carepoint
   cp deploy/staging.env.example .env
   # Edit .env: set SITE_ADDRESS, APP_URL (https://...), POSTGRES_* and DATABASE_URL
   # Generate two independent secrets and paste them into .env:
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # JWT_SECRET
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # FILE_ENCRYPTION_KEY
   # Back up FILE_ENCRYPTION_KEY in a password manager BEFORE uploading any files.
   ```
   `COOKIE_SECURE=true`, `NODE_ENV=production`, `DEV_EMAIL_PREVIEW=false`, `ALLOW_DEMO_SEED=false` are fixed in `docker-compose.yml`.

3. **Build and start:**
   ```bash
   docker compose up -d --build
   docker compose ps          # db, app and caddy healthy
   docker compose logs -f app # migrations run first: "[migrate] applied 0000_..."
   ```
   Caddy obtains a TLS certificate automatically; HTTPS and HSTS are active.

4. **Create the first real super admin (no demo accounts).** The production image excludes devDependencies, so provisioning uses only runtime `pg` + `bcryptjs` inside the container:
   ```bash
   docker compose exec -T \
     -e ADMIN_NAME="Staging Owner" \
     -e ADMIN_EMAIL="owner@your-domain.example" \
     -e ADMIN_PASSWORD="<strong-unique-password>" \
     app node -e '
       const {Pool}=require("pg"); const bcrypt=require("bcryptjs");
       (async()=>{const p=new Pool({connectionString:process.env.DATABASE_URL});
         await p.query("insert into users (name,email,password_hash,role,email_verified,status,is_demo) values ($1,$2,$3,$4,true,$5,false)",
           [process.env.ADMIN_NAME,process.env.ADMIN_EMAIL,await bcrypt.hash(process.env.ADMIN_PASSWORD,12),"super_admin","active"]);
         await p.end(); console.log("super admin created");})();'
   ```
   The password is never logged. Then sign in and create staff/admin accounts in **Admin → Users & Roles** and configure **Admin → Settings** (lab profile, service areas, slots, catalog). Locally (with devDependencies) the equivalent helper is `npm run admin:create`.

5. **Verify the live deployment:**
   ```bash
   BASE_URL=https://demo.your-domain.example \
   ADMIN_EMAIL=owner@your-domain.example ADMIN_PASSWORD=... \
   STAFF_EMAIL=... STAFF_PASSWORD=... \
   node deploy/verify-staging.mjs
   ```
   This checks HTTPS/HSTS/headers, `/api/health`, demo-account refusal, public file isolation, registration, IDOR/unauthorized access, upload → review → quote → accept → book → staff collection → report upload/release → payment → invoice/report download, and admin RBAC. It prints a synthetic order reference for the restart check.

6. **Verify persistence across a restart:**
   ```bash
   docker compose restart app
   VERIFY_ORDER_REF=<reference-from-step-5> \
   VERIFY_PATIENT_EMAIL=<qa-patient-from-step-5> VERIFY_PATIENT_PASSWORD=<its-password> \
   BASE_URL=https://demo.your-domain.example \
   node deploy/verify-staging.mjs
   ```
   Confirm the order is still present and a released report still downloads (proves DB + `FILE_ENCRYPTION_KEY` + volume all match).

7. **Backups:** see `docs/BACKUP_RESTORE.md` (backup `pg_data`, `app_storage`, and `FILE_ENCRYPTION_KEY` separately; run a restore drill).

## Managed alternative: Render Blueprint

1. Fork/push this repository to your Git host and create a Blueprint from `render.yaml`.
2. In the Render dashboard set `APP_URL` to the assigned HTTPS URL, and **copy `FILE_ENCRYPTION_KEY` and `JWT_SECRET` to a password manager** (generated values are only shown once).
3. Confirm `ALLOW_DEMO_SEED=false`, `DEV_EMAIL_PREVIEW=false`, and all `RAZORPAY_*` variables remain blank.
4. Create the first super admin with `npm run admin:create` against `DATABASE_URL` (connection string from the managed Postgres dashboard).
5. Run `deploy/verify-staging.mjs` with `BASE_URL` set to the Render URL.

## Demo account policy

Demo accounts (`patient@example.com`, etc., password `Demo@12345`) are **never seeded** in Docker/Render deployments. Additionally, `src/server/services/auth.ts` rejects login and password reset for any `isDemo=true` user whenever `NODE_ENV=production` and `ALLOW_DEMO_LOGIN !== "true"` (Render sets `ALLOW_DEMO_LOGIN=false`), and `src/server/seed/run.ts` refuses to seed demo data in production. `ALLOW_DEMO_LOGIN=true` exists only for local `npm run start` demo rehearsals (since `next start` sets `NODE_ENV=production`). Verified by `src/tests/edge-cases.test.ts`.

## Environment, cookies, proxy and error logging

- Set `NODE_ENV=production`, `COOKIE_SECURE=true`, `APP_URL=https://...`, `DEV_EMAIL_PREVIEW=false`, `ALLOW_DEMO_SEED=false`.
- `next.config.ts` sets HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, removes `X-Powered-By`; Caddy removes `Server` and terminates TLS.
- Caddy **overwrites** `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`, `X-Forwarded-Host` before proxying. The app's CSRF `Origin` check and IP rate limiting rely on this.
- `src/server/http.ts` logs only `[api:error] <message>` (no stack traces, request bodies or PHI); HTTP 5xx details are generic. Monitor `/api/health` and container logs.

## Database migrations

Schema is managed with versioned SQL in `drizzle/` (generated with `npx drizzle-kit generate`). `deploy/migrate.mjs` applies pending migrations inside a transaction under a PostgreSQL advisory lock and records applied tags in `schema_migrations`. It is idempotent and runs automatically on every container start. Local development continues to use `npm run db:push` against `app_db` (do **not** run `db:migrate` on a database already created via `db:push` without first clearing it).

## SMTP and Razorpay

- **SMTP:** set `SMTP_HOST`, `SMTP_PORT` (465/587), `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`. Without SMTP, no email is sent; in-app notifications work and a PHI-free preview line is logged.
- **Razorpay:** leave all `RAZORPAY_*` variables **blank** for staging. Online payment stays disabled; cash-on-collection and pay-at-lab work with no simulated payments. Only enable after live account/webhook/reconciliation testing.

## Remaining staging/production blockers

- In-memory per-process rate limiting (single instance only; shared store needed before horizontal scaling).
- SMTP and Razorpay not configured or verified against live providers.
- Single instance with local persistent volume; off-site backup/restore drill must be performed before real patient data.
- Privacy policy / terms require legal review; no HIPAA/DPDP/GDPR compliance is claimed.
