# Database schema (PostgreSQL, Drizzle) – `src/db/schema.ts`

Prices are stored as whole rupees (`integer`). Timestamps are `timestamptz`. IDs are UUIDs.

| Table | Purpose | Key constraints / indexes |
|---|---|---|
| `users` | Identity + patient profile + staff profile (designation), role/status enums, lockout counters, soft delete (`deleted_at`) | unique `email`; index `role` |
| `sessions` | Server-side sessions (JWT `sid`), enabling revocation | index `user_id` |
| `auth_tokens` | Password-reset & email-verification tokens (SHA-256 hashed, expiry, single use) | unique `token_hash` |
| `addresses` | Saved addresses (soft delete) | index `user_id` |
| `categories`, `tests` | Catalogue (code, sample type, turnaround, fasting, home collection, price, availability, soft delete) | unique `slug`/`name`/`code`; indexes on category & name |
| `packages`, `package_tests` | Diagnostic packages | unique `slug`, unique (package,test) |
| `cart_items` | Patient test list | unique (user,test) |
| `prescriptions` | Uploaded prescription metadata (file key, hash, MIME, size, consent time, status, reasons, internal notes) | unique `reference`; **partial unique** (user, file hash) for open statuses (duplicate-submission guard) |
| `quotes`, `quote_items` | Quotation versions and items (catalogue-mapped `test_id` or custom item) | unique `reference`; index prescription |
| `slots` | Collection time slots with capacity | – |
| `service_areas` | Serviceable pincodes | unique `pincode` |
| `settings` | Key/value JSON (`lab`, `payments`) – lab profile & payment-method toggles | PK `key` |
| `orders`, `order_items` | Booking, amounts, address snapshot, status, payment status, staff, report file | unique `reference`; **unique `quote_id`** (no duplicate orders); indexes on user/status/(date,slot)/staff |
| `order_status_history` | Every transition: from, to, actor, remarks, `visible_to_patient` | index order |
| `payments` | One row per payment attempt (method, provider ids, status, amount, refunds) | unique `reference`, unique `provider_order_id` |
| `webhook_events` | Processed provider events | unique (provider,event_id) |
| `invoices` | One per order (`INV-…`) | unique number, unique order |
| `notifications` | In-app notifications | index (user, created_at) |
| `support_tickets` | Patient tickets and public contact messages | unique reference |
| `audit_logs` | Who did what, when, from which IP (no PHI payloads) | indexes on time and entity |

### Mapping from the originally requested Mongo models
`PatientProfile`, `StaffProfile` → columns on `users` · `LabProfile` → `settings.lab` · `PrescriptionTestItem`/`QuoteItem` → `quote_items` · `BookingSlot` → `slots` + capacity derived per date · `PasswordResetToken`/`EmailVerificationToken` → `auth_tokens`.

### Retention
Prescriptions, orders, payments and invoices are never hard-deleted by user actions. Patient account deletion scrubs personal identifiers on `users` and soft-deletes addresses; clinical/financial records remain. Catalogue entities are soft-deleted so historical quotes remain valid.
