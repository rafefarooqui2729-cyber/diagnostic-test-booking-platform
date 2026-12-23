# CarePoint Diagnostics – prescription-based diagnostic booking platform

A full-stack web application where patients upload a doctor's prescription, receive a laboratory-confirmed quotation, book home sample collection or a lab visit, pay, and track the order. Laboratory admins, collection staff and a super admin each get a dedicated, role-restricted dashboard.

> This is a **booking and management** platform, **not** a medical diagnosis tool. It never interprets prescriptions automatically, never recommends tests, and every test mapping is done manually by laboratory staff.

---

## ⚠️ Technology stack – what was built, and why it differs from the brief

The target runtime for this project is a **Next.js (App Router) + PostgreSQL (Drizzle ORM)** environment, so the requested React/Vite + Express + MongoDB stack was mapped onto it while preserving the intended architecture:

| Requested | Implemented | Notes |
|---|---|---|
| React + Vite + React Router | **Next.js 16 (App Router)** + React 19 | Server components for public pages & route guards, client components for dashboards |
| Express REST API | **Next.js route handlers** under `/api/v1/**` | Same modular layering: routes → services → models; shared `route()` wrapper gives auth, RBAC, rate limit, CSRF-origin check, validation and centralised errors |
| MongoDB + Mongoose | **PostgreSQL + Drizzle ORM** | Real FK relations, enums, unique/partial indexes, transactions and advisory locks (stronger booking concurrency guarantees) |
| Axios / TanStack Query / RHF / Zod | Typed `fetch` wrapper (`src/lib/client.ts`) with timeout + safe-GET retry, a small `useApi` hook, config-driven `FieldsForm`, **Zod** (server-side validation) | |
| Toast / Lucide / Recharts | `sonner` / `lucide-react` / `recharts` | |
| Vitest, RTL, Supertest | **Vitest + React Testing Library** (route handlers are invoked directly with real `Request` objects against a real test database – equivalent to Supertest) | |
| Playwright E2E | **Not implemented** (see limitations). The full workflow is covered by an API-level end-to-end test against a real database. | |
| Cloudinary / private storage | Pluggable `StorageProvider` interface (`STORAGE_DRIVER=local` \| `supabase`): **AES-256-GCM-encrypted** files stored either in a private local directory (`STORAGE_DIR`) or the private Supabase Storage bucket `diagnostic-private-files` (server-side service-role client only, never public URLs) | |
| Auth: JWT + bcryptjs + RBAC | Same: signed JWT in an **HTTP-only, SameSite=Lax cookie**, backed by a server-side `sessions` table (logout/disable revokes immediately), bcryptjs (cost 12) | |

The MongoDB model list maps to PostgreSQL tables as follows: `User` + `PatientProfile` + `StaffProfile` → `users`; `Address` → `addresses`; `LabProfile` → `settings`; `PrescriptionTestItem` + `QuoteItem` → `quote_items` (mapping happens while building the quotation); `BookingSlot` → `slots` (+ capacity counted per date from `orders`); `PasswordResetToken` + `EmailVerificationToken` → `auth_tokens`. See `docs/DATABASE_SCHEMA.md`.

## Features

**Patient** – register/login/logout, email verification, password reset, profile + completion meter, saved addresses, catalogue search/filter/sort/pagination, test list ("cart") that can be attached to an upload, prescription upload (JPG/PNG/PDF, consent flow, progress bar), review status, clarification replies, quotation accept/decline, booking (home collection or lab visit, live slot availability, serviceable pincodes, payment method), visual order tracking timeline, cancel/reschedule within rules, payments & printable invoices, report download when released, notifications, support tickets, account deletion (personal data scrubbed, records retained).

**Lab admin** – dashboard (stats/charts from real data), prescription review queue with secure viewer, accept/clarify/reject, manual test mapping to catalogue or custom items, quotation builder (qty, price, notes, collection charge, discount, internal notes), order management (validated status transitions, reschedule, staff assignment, report upload), catalogue/categories/packages CRUD, slots & capacity, service pincodes, payment methods, payments (record cash, refunds), invoices, support inbox, audit log, CSV exports, lab profile and "why choose us" claims.

**Collection staff** – only their assigned bookings: details, address, contact, tests, instructions; accept / on the way / arrived / collected / failed (with reason) / private notes; work history. No financial reports, no unrelated patients.

**Super admin** – everything an admin can do, plus create/disable/activate admin & staff accounts, change roles, security-event audit view. Lab admins cannot create admins or promote anyone; nobody can change their own role.

## Screenshots

Captured from the running demo application (synthetic "DEMO DATA" only):

| Public landing | Diagnostic tests catalogue |
|---|---|
| ![Home page](docs/screenshots/01-home.png) | ![Tests catalogue](docs/screenshots/02-tests-catalogue.png) |

| Patient dashboard | Admin prescription review queue | Staff collections |
|---|---|---|
| ![Patient dashboard](docs/screenshots/03-patient-dashboard.png) | ![Admin review queue](docs/screenshots/04-admin-review-queue.png) | ![Staff collections](docs/screenshots/05-staff-collections.png) |

## Folder structure

```
src/
  app/
    (site)/            public pages (home, tests, packages, FAQ, auth…)
    dashboard/         patient portal
    admin/             lab-admin / super-admin portal
    staff/             collection-staff portal
    api/v1/**          REST API route handlers (thin)
  server/
    config.ts          validated env access
    http.ts            route() wrapper: auth, RBAC, rate-limit, CSRF origin check, errors
    auth.ts            sessions, JWT, bcrypt
    services/          business rules (auth, prescriptions, quotes, orders, payments, invoices, catalog, stats)
    storage.ts         encrypted private file storage + upload validation (magic bytes)
    notify.ts          audit log, in-app notifications, email (SMTP or dev preview)
    seed/              demo data
  db/                  Drizzle schema + client
  components/          UI kit, dashboard shell, forms
  lib/                 constants (status machine), client API helpers
  tests/               Vitest suites
drizzle/               generated versioned SQL migrations + journal
deploy/                Caddyfile, migration runner, entrypoint, staging verifier, env template
Dockerfile             multi-stage standalone production image
docker-compose.yml     single-node staging stack (app + PostgreSQL + Caddy)
render.yaml            optional managed Blueprint alternative
docs/                  architecture, schema, API, security, testing, deployment, backup/restore
```

## Prerequisites

* Node.js ≥ 20 (developed on 22) and npm
* PostgreSQL 14+ (a local instance or a hosted one such as Neon/Supabase/RDS)

## Setup

### Linux / macOS
```bash
npm install
cp .env.example .env
# generate secrets and paste them into .env
openssl rand -hex 32   # JWT_SECRET
openssl rand -hex 32   # FILE_ENCRYPTION_KEY
createdb app_db && createdb app_db_test   # or create them with your tool of choice
npm run db:push            # create tables in DATABASE_URL
npm run db:push:test       # create tables in TEST_DATABASE_URL (edit drizzle.test.config.ts if needed)
npm run seed               # demo data (development only)
npm run dev                # http://localhost:3000
```

### Windows PowerShell
```powershell
npm install
Copy-Item .env.example .env
# generate secrets:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # run twice → JWT_SECRET, FILE_ENCRYPTION_KEY
# create databases (psql must be on PATH)
psql -U postgres -c "CREATE DATABASE app_db"
psql -U postgres -c "CREATE DATABASE app_db_test"
npm run db:push
npm run db:push:test
npm run seed
npm run dev
```

`npm run seed -- --reset` wipes and rebuilds the demo data. The seed refuses to run when `NODE_ENV=production` unless `ALLOW_DEMO_SEED=true`.

**Environment configuration:** copy `.env.example` (development) or `.env.production.example` (staging/production template, no secrets) and generate independent secrets with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` (run twice for `JWT_SECRET` and `FILE_ENCRYPTION_KEY`). `.env` is git-ignored; never commit secrets. `drizzle.config.ts` and `drizzle.test.config.ts` read `DATABASE_URL` / `TEST_DATABASE_URL` from `.env`.

**Database setup:** `npm run db:push` applies the Drizzle schema to `DATABASE_URL`; `npm run db:push:test` applies it to `TEST_DATABASE_URL`. For controlled rollouts use `npx drizzle-kit generate`. Backup/restore instructions (database + encrypted files + encryption key) are in `docs/BACKUP_RESTORE.md`.

### Demo accounts (development / staging demo data ONLY)

> **Warning:** these are publicly documented default credentials flagged `isDemo=true` in the database. Never deploy them to a public/production instance. Demo seeding is refused when `NODE_ENV=production`, and `authenticate()` / `requestPasswordReset()` additionally block `isDemo=true` accounts in production. Use `npm run admin:create` (or the container provisioning command in `docs/DEPLOYMENT.md`) for the first real super admin.

| Role | Email | Password |
|---|---|---|
| Patient | `patient@example.com` | `Demo@12345` (value of `DEMO_SEED_PASSWORD`) |
| Lab admin | `admin@example.com` | same |
| Collection staff | `staff@example.com` | same |
| Super admin | `superadmin@example.com` | same |

Also seeded: `patient2@example.com`, `staff2@example.com`, 12 categories, 34 tests, 6 packages, 5 slots, 8 serviceable pincodes, prescriptions in several states (synthetic PDFs labelled "DEMO DATA"), a booked and a completed order. Prices and test details are sample data.

## Testing

```bash
npm test                    # 71 Vitest tests across 7 files (API integration, security, edge cases, both storage adapters, RTL components)
npm run typecheck           # tsc --noEmit
npm run lint                # eslint .
npm run build               # production build (Next.js standalone output)
```
Backend suites use the database in `TEST_DATABASE_URL` (default `app_db_test`) and **truncate it** – never point it at real data. `deploy/migrate.mjs` applies versioned SQL migrations from `drizzle/` on fresh staging databases (`npm run db:migrate` locally). See `docs/TESTING.md` for coverage details and browser verification notes.

## Production build and staging deployment

```bash
npm ci
npm run build
npm run start     # next start (NODE_ENV=production, COOKIE_SECURE=true, HTTPS via proxy/platform)
```

**Deployment status: prepared, not deployed.** Target: **Supabase Free + Render Free (₹0)** using the new `STORAGE_DRIVER=supabase` private encrypted bucket adapter (`diagnostic-private-files`) and `render.yaml` Node Free Web Service. Deployment awaits your Supabase/Render credentials; no live URL exists yet.

The default `STORAGE_DRIVER=local` preserves the encrypted local-disk adapter (local development and Docker Compose). Vercel serverless remains unsuitable for local-disk storage. Full Supabase setup guide: `docs/SUPABASE_SETUP.md`. Render + Supabase runbook: `docs/SUPABASE_RENDER.md`. Alternative self-hosted runbook: `docs/ORACLE_ALWAYS_FREE.md`. General guide: `docs/DEPLOYMENT.md`. Live verification helper: `deploy/verify-staging.mjs`. Backup/restore: `docs/BACKUP_RESTORE.md`.

## Configuration guides

* **Payment gateway (Razorpay)** – set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`; in the Razorpay dashboard point the webhook to `https://<host>/api/v1/payments/webhook` and enable `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`. Without credentials, **online payment is disabled** and cash-on-collection / pay-at-lab remain fully functional. No simulated payments exist. Payment is marked paid only after server-side signature verification or a signed webhook, and the amount must equal the order total.
* **Email** – set `SMTP_*`. Without SMTP, no email is sent; in-app notifications still work and the server logs a PHI-free preview line (verification/reset links are logged only outside production or when `DEV_EMAIL_PREVIEW=true`).
* **Prescription storage** – files are written encrypted to `STORAGE_DIR` (outside `public/`) and streamed only after authorisation. To use S3/GCS/Cloudinary, implement `StorageProvider` in `src/server/storage.ts` (`put/get/remove`).
* **Branding & contact** – Admin → Settings → Lab profile (name, tagline, contact, hours, collection charge, "why choose us" claims, optional compliance statement – empty by default so no unverified claims are shown).

## Security summary

bcrypt password hashing + password policy; HTTP-only SameSite cookies with server-side session revocation; Origin check on state-changing requests (CSRF); RBAC in every route plus ownership checks in services; UUID validation; Zod validation on every body; parameterised queries (Drizzle); upload validation by extension, MIME and magic bytes with size limit; files encrypted at rest and never public; audit log of staff access to prescriptions and every price/status/quote/booking action; rate limiting (in-memory – use a shared store such as Redis if you run multiple instances); account lockout after 5 failures; security headers; generic auth errors to prevent enumeration; no secrets or PHI in logs. Details in `docs/SECURITY.md`.

## Troubleshooting

* **`JWT_SECRET (min 32 characters) must be set`** – add secrets to `.env`.
* **`relation "users" does not exist`** – run `npm run db:push`.
* **Cannot log in after `seed`** – the password is `DEMO_SEED_PASSWORD` at seed time; re-run `npm run seed -- --reset`.
* **Session cookie not sent in production** – you set `COOKIE_SECURE=true` but are using plain HTTP.
* **Tests fail with connection errors** – create the `app_db_test` database and run `npm run db:push:test`.
* **Uploads rejected** – only JPG/PNG/PDF whose file signature matches, ≤ `MAX_UPLOAD_MB`.

## Verified vs production-dependent

**Verified locally** (against PostgreSQL + real HTTP + headless Chrome): registration/login/logout and password reset; RBAC and IDOR protections across all four roles; encrypted private uploads and report downloads with release gating; quotation acceptance/rejection; booking rules, slot capacity and duplicate prevention; staff collection workflow; status transitions; cash/offline payment recording, invoice generation and CSV exports; concurrent webhook/reset-token single-use guarantees; database and file persistence across restarts; zero lint errors, zero type errors, zero browser console/hydration errors.

**Not verified in this environment / production-dependent:**
* Razorpay checkout, signed webhooks and refunds were tested with locally generated HMAC signatures only – **not** against a live Razorpay account. Online payment is disabled until credentials are configured.
* SMTP delivery has not been exercised against a real SMTP server. Without SMTP no email is sent; in-app notifications still work.
* Multi-instance scaling, shared rate limiting, off-site backup drills and object storage (S3/GCS) require deployment-specific setup.
* Privacy policy / terms require legal review; no HIPAA/DPDP/GDPR compliance is claimed.

## Known limitations (honest status)

* **Suitability:** ready for portfolio demonstration and staging deployment; **not** ready for real patient-data production without the items in `docs/DEPLOYMENT.md` §9 (shared rate limiting, persistent/object storage with tested backups, legal/security review).
* No bundled Playwright browser E2E suite; the full workflow is covered by API integration tests against a real database plus manual headless Chrome verification.
* Both `local` (encrypted disk) and `supabase` (private encrypted bucket) storage adapters ship; OCR assistance is not implemented (human review only).
* Discount codes and editable notification templates are not implemented – discounts are entered per quotation, and notification text is defined in code.
* Rate limiting and lockout counters for IPs are in-memory (per process).
* Access tokens are 8-hour sessions with server-side revocation; there is no refresh-token rotation.
#   d i a g n o s t i c - t e s t - b o o k i n g - p l a t f o r m  
 