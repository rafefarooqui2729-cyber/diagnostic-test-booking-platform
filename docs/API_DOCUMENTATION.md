# REST API – base path `/api/v1`

Responses: `{ "success": true, "message": "…", "data": {…}, "meta": {…} }` or `{ "success": false, "message": "Validation failed", "errors": [{ "field": "email", "message": "…" }] }`.
Auth: HTTP-only cookie `dx_session` set by login/register. State-changing requests from browsers must be same-origin (Origin header checked). Pagination: `?page=1&limit=10` → `meta.{page,limit,total,totalPages}`. Postman: log in first and let the cookie jar persist.

Status codes: 400 bad input · 401 unauthenticated · 403 forbidden · 404 not found (also used to hide others' resources) · 409 conflict/invalid transition · 413 too large · 415 unsupported file · 422 validation · 429 rate-limited/locked · 503 provider not configured.

## Auth
`POST /auth/register` · `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` · `POST /auth/forgot-password` · `POST /auth/reset-password` · `POST /auth/verify-email`

## Public
`GET /catalog/categories` · `GET /catalog/tests?q&category&minPrice&maxPrice&available&home&sort(name|name_desc|price_asc|price_desc|newest)` · `GET /catalog/tests/:code` (with related tests) · `GET /catalog/packages` · `GET /slots?date=YYYY-MM-DD` · `GET /service-areas?pincode=` · `GET /lab` · `POST /contact`

## Patient (role `patient`)
| | |
|---|---|
| `GET/PATCH/DELETE /profile`, `POST /profile/password` | profile, notification preference, change password, delete account |
| `GET/POST /addresses`, `PATCH/DELETE /addresses/:id` | |
| `GET/POST/PATCH/DELETE /cart` | test list |
| `GET /prescriptions?status&q`, `POST /prescriptions` (multipart: `file`, `addressId?`, `notes?`, `consent=true`, `privacy=true`, `tests?` JSON) | upload |
| `GET /prescriptions/:id`, `GET /prescriptions/:id/file[?download=1]`, `POST /prescriptions/:id/cancel`, `POST /prescriptions/:id/respond` | |
| `GET /quotes/:id`, `POST /quotes/:id/accept`, `POST /quotes/:id/reject` | |
| `GET/POST /orders`, `GET /orders/:id`, `POST /orders/:id/cancel`, `POST /orders/:id/reschedule`, `GET /orders/:id/report`, `GET /orders/:id/invoice` | booking is idempotent per quote |
| `GET /payments`, `POST /payments` (initiate online), `POST /payments/verify`, `POST /payments/failed` | |
| `GET /notifications`, `POST /notifications/read` | |
| `GET/POST /support` | |

## Admin (roles `admin`, `super_admin`)
`GET /admin/stats?from&to` · `GET /admin/prescriptions?status&q&from&to` · `POST /admin/prescriptions/:id/review` (`start_review|request_clarification|reject`) · `POST /admin/prescriptions/:id/quote` ·
`GET/POST /admin/tests`, `PATCH/DELETE /admin/tests/:id` · `GET/POST /admin/categories`, `PATCH/DELETE /admin/categories/:id` · `GET/POST /admin/packages`, `PATCH/DELETE /admin/packages/:id` ·
`GET /admin/orders?q&status&paymentStatus&method&staffId&from&to`, `GET/PATCH /admin/orders/:id` (`action: status|assign|reschedule|notes`), `POST /admin/orders/:id/report` (multipart) ·
`GET/POST /admin/slots`, `PATCH/DELETE /admin/slots/:id` · `GET/POST /admin/service-areas`, `PATCH/DELETE /admin/service-areas/:id` · `GET/PUT /admin/settings` ·
`GET/POST /admin/users`, `PATCH /admin/users/:id` · `GET /admin/payments`, `POST /admin/payments/:id` (`mark_paid|mark_failed|refund`) · `GET /admin/invoices` · `GET /admin/support`, `PATCH /admin/support/:id` · `GET /admin/audit` · `GET /admin/export?type=orders|payments|patients|tests|audit`

## Staff (role `staff`)
`GET /staff/bookings?scope=active|history` · `GET /staff/bookings/:id` · `POST /staff/bookings/:id/status` (`accept|on_the_way|arrived|collected|failed|note`, `remarks`)

## Webhook
`POST /payments/webhook` – Razorpay; verified with `X-Razorpay-Signature` (HMAC-SHA256 over raw body); duplicates identified by `X-Razorpay-Event-Id`.
