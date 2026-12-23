# Project architecture

## Overview
A single Next.js 16 application (App Router) serves the UI and a versioned REST API (`/api/v1`) backed by PostgreSQL via Drizzle ORM. Business rules live in a service layer; route handlers are thin.

```
Browser ──► Next.js pages (server components: guards + public data)
        └─► /api/v1/* route handlers ──► route() wrapper ──► services ──► Drizzle ──► PostgreSQL
                                           │                    └──► storage (encrypted private files)
                                           └ auth cookie → sessions table → RBAC
```

## Layers
| Layer | Location | Responsibility |
|---|---|---|
| Routes | `src/app/api/v1/**/route.ts` | Parse input (Zod), declare allowed roles, call a service, return `{success,message,data,meta}` |
| Wrapper | `src/server/http.ts` | Cookie → session user, role check, CSRF origin check, rate limit, central error mapping (`ApiError`, `ZodError`, PG error codes) |
| Services | `src/server/services/*` | All business rules: status machine, booking capacity, ownership checks, payment verification |
| Models | `src/db/schema.ts` | Tables, enums, indexes, constraints |
| Config | `src/server/config.ts` | Lazily validated env access |
| Jobs | – | No background jobs are required; slot capacity & expiry are computed at request time |

## Core workflows
1. **Prescription** `submitted → under_review ⇄ requires_clarification → quote_ready → patient_accepted → converted_to_order` (or `rejected`, `patient_declined`, `cancelled`). `draft` exists in the enum for future use (uploads are submitted immediately).
2. **Quotation** `draft/sent → accepted | rejected | superseded`. Totals are always recomputed server-side. Admin edits supersede previous open quotes.
3. **Booking** (one transaction): row-lock the accepted quote → idempotency check (unique `orders.quote_id`) → validate tests (active/available/home-collectable), address ownership, serviceable pincode, date/lead-time, slot → `pg_advisory_xact_lock(date:slot)` → capacity count → create order, items, history, payment placeholder.
4. **Order status machine** (`src/lib/constants.ts → ORDER_TRANSITIONS`) enforced in `changeStatus()` with history rows (`from`, `to`, actor, remarks, patient-visibility flag).
5. **Payments** cash/pay-at-lab are recorded by admins; online uses Razorpay Orders API, client-side checkout, **server-side HMAC verification**, signed + de-duplicated webhooks (`webhook_events` unique key), amount equality checks, refund workflow.

## Roles
`patient`, `staff` (assigned bookings only), `admin` (lab operations), `super_admin` (accounts, roles, security audit). Role changes: super admin only; nobody can change their own role/status.
