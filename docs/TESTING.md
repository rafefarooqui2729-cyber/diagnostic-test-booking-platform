# Testing

Run everything: `npm test` (Vitest, sequential). Backend suites use `TEST_DATABASE_URL` (default `postgresql://…/app_db_test`) and **truncate** it before each file, then load the demo seed. Route handlers are called directly with real `Request` objects (no mocks of the database, storage or services).

| File | Covers |
|---|---|
| `auth.test.ts` | register, duplicate email, password policy, invalid credentials (no enumeration), login/me/logout (server-side revocation), tampered token, CSRF origin, lockout, password reset (single use, no enumeration, expired token), patient blocked from admin API |
| `security.test.ts` | IDOR (prescription, file, order, invoice, cancel), unauthenticated/staff file access, admin notes never leaked, malformed ids, staff scoping & no financial data, staff cannot change prices, price change audited, admin cannot create admins/promote, self-promotion blocked, super admin role management |
| `workflow.test.ts` | upload (valid / bad type / spoofed content / oversize / no consent / anonymous / wrong role / duplicate), review, rejection with reason, quote totals, accept/decline/ownership, discount validation, booking before acceptance, successful booking, past & far dates, non-serviceable pincode, foreign address, **concurrent duplicate booking**, lab visit fee waiver, capacity/full slot/disabled slot, cancel & reschedule, invalid transitions, final-state enforcement, and the **full end-to-end flow** (upload → review → quote → accept → book → confirm → assign → staff accept/on the way/arrived/collected → processing → report → completed → payment recorded → history, invoice, revenue stats) |
| `payments.test.ts` | valid signature, idempotent verify, invalid signature, other-user verify blocked, failed payment, amount mismatch (API + webhook), webhook signature, duplicate webhook, payment.failed event, refund authorisation, partial → full refund, over-refund, cancellation of paid order → refund initiated |
| `frontend.test.tsx` | (React Testing Library, jsdom) login submit/redirect/error, registration field errors, API client retry/timeouts, `FieldsForm` duplicate-submit protection, pagination, status badge, order timeline |
| `edge-cases.test.ts` | Files encrypted at rest and decrypted with the key, storage-key path-traversal rejection, filename normalisation and magic-byte validation, early `Content-Length` upload rejection, report access before/after release across roles, invoice idempotence and total integrity, concurrent webhook event claim, concurrent single-use password reset token, super-admin-only audit CSV export, production demo-seed refusal |

Total: 65 tests across 6 files (including production demo-login/reset blocking).

## Browser verification
The booking workflow is exercised end-to-end through the API against a real database. In addition, headless Chrome (CDP) was used to verify public pages, real form logins for patient/admin/staff, role dashboards, and zero console/network/hydration errors. A reproducible Playwright suite is **not** bundled.
