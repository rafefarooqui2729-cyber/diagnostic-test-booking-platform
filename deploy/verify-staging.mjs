/** Post-deployment verification for a live staging instance.
 * Creates only synthetic test data and a fresh random patient (never demo credentials).
 *
 * Required env: BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD
 * Optional env: STAFF_EMAIL, STAFF_PASSWORD (enables full staff collection workflow)
 * Optional restart-persistence check: VERIFY_ORDER_REF, VERIFY_PATIENT_EMAIL, VERIFY_PATIENT_PASSWORD
 *
 * Usage: node deploy/verify-staging.mjs
 */
import { randomBytes } from "node:crypto";

const BASE = (process.env.BASE_URL || "").replace(/\/$/, "");
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const STAFF_EMAIL = process.env.STAFF_EMAIL;
const STAFF_PASSWORD = process.env.STAFF_PASSWORD;
let failures = 0;
const check = (cond, label) => {
  if (cond) console.log(`  OK   ${label}`);
  else { failures++; console.log(`  FAIL ${label}`); }
};

async function req(method, path, { cookie, body, form, headers = {} } = {}) {
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  if (body !== undefined) h["content-type"] = "application/json";
  const res = await fetch(BASE + path, {
    method,
    headers: h,
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    redirect: "manual",
  });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("json") ? await res.json().catch(() => null) : await res.text();
  if (res.status >= 500) { failures++; console.log(`  FAIL 5xx ${method} ${path}: ${res.status} ${String(data).slice(0, 200)}`); }
  return { status: res.status, data, headers: res.headers };
}
const login = async (email, password) => {
  const r = await req("POST", "/api/v1/auth/login", { body: { email, password }, headers: { origin: BASE } });
  check(r.status === 200, `login ${email}`);
  if (r.status !== 200) throw new Error(`Login failed for ${email}: ${r.status}`);
  const setCookie = r.headers.get("set-cookie") || "";
  check(/HttpOnly/i.test(setCookie) && /Secure/i.test(setCookie), "cookie is HttpOnly + Secure");
  return setCookie.split(";")[0];
};
const pdf = (label) => new File([Buffer.from(`%PDF-1.4\n% ${label}\n%%EOF`, "latin1")], `${label}.pdf`, { type: "application/pdf" });

const persistenceOnly = Boolean(process.env.VERIFY_ORDER_REF);
if (!BASE || (!persistenceOnly && (!ADMIN_EMAIL || !ADMIN_PASSWORD))) {
  console.error("Set BASE_URL, ADMIN_EMAIL and ADMIN_PASSWORD (or VERIFY_ORDER_REF + patient credentials for persistence-only check)");
  process.exit(2);
}
check(BASE.startsWith("https://"), "BASE_URL uses HTTPS");

console.log("1. Public surface and security headers");
const home = await req("GET", "/");
check(home.status === 200, "GET /");
check((home.headers.get("strict-transport-security") || "").includes("max-age"), "HSTS header");
check(home.headers.get("x-frame-options") === "DENY", "X-Frame-Options: DENY");
check(home.headers.get("x-content-type-options") === "nosniff", "nosniff header");
check((await req("GET", "/api/health")).data?.ok === true, "database health");
check((await req("GET", "/storage/prescriptions/00000000-0000-4000-8000-000000000000.bin")).status === 404, "storage not publicly served");
check((await req("GET", "/tests")).status === 200, "public tests catalogue");

console.log("2. Demo accounts are blocked");
const demo = await req("POST", "/api/v1/auth/login", { body: { email: "patient@example.com", password: "Demo@12345" }, headers: { origin: BASE } });
check(demo.status === 403 || demo.status === 401, `demo patient login blocked (${demo.status})`);
const demoAdmin = await req("POST", "/api/v1/auth/login", { body: { email: "admin@example.com", password: "Demo@12345" }, headers: { origin: BASE } });
check(demoAdmin.status === 403 || demoAdmin.status === 401, `demo admin login blocked (${demoAdmin.status})`);

if (process.env.VERIFY_ORDER_REF && process.env.VERIFY_PATIENT_EMAIL && process.env.VERIFY_PATIENT_PASSWORD) {
  console.log("2b. Restart persistence check");
  const c = await login(process.env.VERIFY_PATIENT_EMAIL, process.env.VERIFY_PATIENT_PASSWORD);
  const orders = await req("GET", "/api/v1/orders", { cookie: c });
  check((orders.data?.data || []).some((o) => o.reference === process.env.VERIFY_ORDER_REF), `order ${process.env.VERIFY_ORDER_REF} persisted`);
  console.log(`FAILURES: ${failures}`);
  process.exit(failures ? 1 : 0);
}

const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);

console.log("3. Patient registration and prescription upload");
const suffix = randomBytes(4).toString("hex");
const email = `qa-${suffix}@example.invalid`;
const password = `Qa!${suffix}A9#x`;
const reg = await req("POST", "/api/v1/auth/register", {
  body: { name: "QA Staging Patient", email, password, acceptTerms: true },
  headers: { origin: BASE },
});
check(reg.status === 201, "register fresh patient");
const patient = (reg.headers.get("set-cookie") || "").split(";")[0];
const addr = await req("POST", "/api/v1/addresses", {
  cookie: patient,
  body: { label: "QA Home", line1: "12 QA Street", city: "Bengaluru", state: "KA", pincode: "560034" },
  headers: { origin: BASE },
});
check(addr.status === 201 || addr.status === 200, "create serviceable address");
const addressId = addr.data?.data?.id;

const form = new FormData();
form.set("file", pdf(`STAGING-SYNTHETIC-${suffix}`));
form.set("addressId", addressId || "");
form.set("consent", "true");
form.set("privacy", "true");
form.set("notes", "Synthetic staging QA data – not a real prescription");
const up = await req("POST", "/api/v1/prescriptions", { cookie: patient, form, headers: { origin: BASE } });
check(up.status === 201, "upload prescription");
const rxId = up.data?.data?.id;

console.log("4. Unauthorized access checks");
const otherReg = await req("POST", "/api/v1/auth/register", {
  body: { name: "QA Other Patient", email: `qa2-${suffix}@example.invalid`, password: `Qa!${suffix}B9#y`, acceptTerms: true },
  headers: { origin: BASE },
});
const other = (otherReg.headers.get("set-cookie") || "").split(";")[0];
check((await req("GET", `/api/v1/prescriptions/${rxId}/file`, { cookie: other })).status === 404, "other patient cannot read prescription file");
check((await req("GET", `/api/v1/prescriptions/${rxId}/file`)).status === 401, "anonymous cannot read prescription file");
check((await req("GET", `/api/v1/prescriptions/${rxId}/file`, { cookie: admin })).status === 200, "admin can read prescription file");

console.log("5. Quotation and booking");
check((await req("POST", `/api/v1/admin/prescriptions/${rxId}/review`, { cookie: admin, body: { action: "start_review" }, headers: { origin: BASE } })).status === 200, "admin starts review");
const catalog = await req("GET", "/api/v1/catalog/tests");
const test = (catalog.data?.data || []).find((t) => t.code === "CBC01") || (catalog.data?.data || [])[0];
const quote = await req("POST", `/api/v1/admin/prescriptions/${rxId}/quote`, {
  cookie: admin,
  body: { items: [{ testId: test.id, name: test.name, code: test.code, quantity: 1, unitPrice: test.price }], collectionCharge: 100, discount: 0, send: true },
  headers: { origin: BASE },
});
check(quote.status === 201, "admin sends quotation");
const quoteId = quote.data?.data?.id;
check((await req("POST", `/api/v1/quotes/${quoteId}/accept`, { cookie: patient, headers: { origin: BASE } })).status === 200, "patient accepts quotation");

const d = new Date();
d.setUTCDate(d.getUTCDate() + 3);
const date = d.toISOString().slice(0, 10);
const slot = ((await req("GET", `/api/v1/slots?date=${date}`)).data?.data || []).find((s) => s.bookable);
check(Boolean(slot), "bookable slot available");
const book = await req("POST", "/api/v1/orders", {
  cookie: patient,
  body: { quoteId, method: "home", date, slotId: slot?.id, addressId, phone: "9000000000", paymentMethod: "cash_on_collection" },
  headers: { origin: BASE },
});
check(book.status === 201, "patient books home collection");
const orderId = book.data?.data?.id;
const orderRef = book.data?.data?.reference;
check((await req("GET", `/api/v1/orders/${orderId}`, { cookie: other })).status === 404, "other patient cannot view order");
check((await req("GET", `/api/v1/orders/${orderId}/invoice`, { cookie: other })).status === 404, "other patient cannot view invoice");

console.log("6. Confirmation, staff collection, report release, payment");
const patch = (body) => req("PATCH", `/api/v1/admin/orders/${orderId}`, { cookie: admin, body, headers: { origin: BASE } });
check((await patch({ action: "status", to: "confirmed" })).status === 200, "admin confirms order");
if (STAFF_EMAIL && STAFF_PASSWORD) {
  const users = await req("GET", "/api/v1/admin/users?role=staff", { cookie: admin });
  const staffUser = (users.data?.data || []).find((u) => u.email === STAFF_EMAIL);
  check(Boolean(staffUser), "staff account found");
  if (staffUser) {
    check((await patch({ action: "assign", staffId: staffUser.id })).status === 200, "admin assigns staff");
    const staff = await login(STAFF_EMAIL, STAFF_PASSWORD);
    for (const action of ["accept", "on_the_way", "arrived", "collected"]) {
      check((await req("POST", `/api/v1/staff/bookings/${orderId}/status`, { cookie: staff, body: { action }, headers: { origin: BASE } })).status === 200, `staff ${action}`);
    }
  }
} else {
  console.log("  SKIP staff steps (STAFF_EMAIL / STAFF_PASSWORD not set)");
}
check((await patch({ action: "status", to: "processing" })).status === 200, "admin sets processing");
const rf = new FormData();
rf.set("file", pdf(`STAGING-REPORT-${suffix}`));
check((await req("POST", `/api/v1/admin/orders/${orderId}/report`, { cookie: admin, form: rf, headers: { origin: BASE } })).status === 200, "admin uploads synthetic report");
check((await patch({ action: "status", to: "report_ready" })).status === 200, "admin releases report");
check((await patch({ action: "status", to: "completed" })).status === 200, "admin completes order");

const payment = (await req("GET", "/api/v1/payments", { cookie: patient })).data?.data?.find((p) => p.orderId === orderId);
check(Boolean(payment), "payment record created");
if (payment) {
  check((await req("POST", `/api/v1/admin/payments/${payment.id}`, { cookie: admin, body: { action: "mark_paid" }, headers: { origin: BASE } })).status === 200, "admin records offline payment");
}
const inv = await req("GET", `/api/v1/orders/${orderId}/invoice`, { cookie: patient });
check(inv.status === 200 && String(inv.data).includes("INV-"), "patient invoice generated");
const rep = await req("GET", `/api/v1/orders/${orderId}/report`, { cookie: patient });
check(rep.status === 200 && String(rep.data).startsWith("%PDF"), "patient downloads released report");
check((await req("GET", `/api/v1/orders/${orderId}/report`, { cookie: other })).status === 404, "other patient cannot download report");
check((await req("GET", `/api/v1/admin/stats`, { cookie: patient })).status === 403, "patient blocked from admin stats");

console.log(`\nCreated synthetic order: ${orderRef} (patient: ${email})`);
console.log("To verify persistence after restart:");
console.log(`  VERIFY_ORDER_REF=${orderRef} VERIFY_PATIENT_EMAIL=${email} VERIFY_PATIENT_PASSWORD=<password> node deploy/verify-staging.mjs`);
console.log(`FAILURES: ${failures}`);
process.exit(failures ? 1 : 0);
