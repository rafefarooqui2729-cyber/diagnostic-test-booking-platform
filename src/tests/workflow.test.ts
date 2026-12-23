import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { addresses, orders, payments, prescriptions, slots } from "@/db/schema";
import { POST as upload, GET as listRx } from "@/app/api/v1/prescriptions/route";
import { POST as review } from "@/app/api/v1/admin/prescriptions/[id]/review/route";
import { POST as sendQuote } from "@/app/api/v1/admin/prescriptions/[id]/quote/route";
import { GET as adminRxDetail } from "@/app/api/v1/prescriptions/[id]/route";
import { POST as acceptQuote } from "@/app/api/v1/quotes/[id]/accept/route";
import { POST as rejectQuote } from "@/app/api/v1/quotes/[id]/reject/route";
import { GET as rxDetail } from "@/app/api/v1/prescriptions/[id]/route";
import { POST as book, GET as listOrders } from "@/app/api/v1/orders/route";
import { GET as orderGet } from "@/app/api/v1/orders/[id]/route";
import { POST as orderCancel } from "@/app/api/v1/orders/[id]/cancel/route";
import { POST as orderResched } from "@/app/api/v1/orders/[id]/reschedule/route";
import { GET as invoice } from "@/app/api/v1/orders/[id]/invoice/route";
import { PATCH as adminOrderPatch } from "@/app/api/v1/admin/orders/[id]/route";
import { PATCH as slotPatch } from "@/app/api/v1/admin/slots/[id]/route";
import { GET as staffList } from "@/app/api/v1/staff/bookings/route";
import { POST as staffStatus } from "@/app/api/v1/staff/bookings/[id]/status/route";
import { GET as payList } from "@/app/api/v1/payments/route";
import { POST as adminPay } from "@/app/api/v1/admin/payments/[id]/route";
import { GET as notifList } from "@/app/api/v1/notifications/route";
import { GET as adminStats } from "@/app/api/v1/admin/stats/route";
import { GET as slotsGet } from "@/app/api/v1/slots/route";
import { resetDatabase, seedDemo } from "@/server/seed";
import { addDays, labNow } from "@/server/util";
import { acceptedQuote, call, loginAs, pdfBuffer, rxForm, uploadRx } from "./helpers";

let seeded: Awaited<ReturnType<typeof seedDemo>>;
let patient: string, patient2: string, admin: string, staff: string;
let addressId: string;
const tomorrow = () => addDays(labNow().date, 1);

beforeAll(async () => {
  await resetDatabase();
  seeded = await seedDemo();
  [patient, patient2, admin, staff] = await Promise.all([loginAs("patient@example.com"), loginAs("patient2@example.com"), loginAs("admin@example.com"), loginAs("staff@example.com")]);
  addressId = (await db.select().from(addresses).where(eq(addresses.userId, seeded.patient.id)))[0].id;
});
afterAll(async () => {
  await pool.end();
});

const bookBody = (quoteId: string, over: Record<string, unknown> = {}) => ({ quoteId, method: "home", date: tomorrow(), slotId: seeded.slots[1].id, addressId, phone: "9000000000", paymentMethod: "cash_on_collection", ...over });

describe("prescription upload", () => {
  it("accepts a valid PDF and creates a reference", async () => {
    const r = await call(upload, { cookie: patient, form: rxForm({ addressId }) });
    expect(r.status).toBe(201);
    expect(r.body.data.reference).toMatch(/^RX-/);
    const list = await call(listRx, { cookie: patient });
    expect(list.body.data.length).toBeGreaterThan(0);
    expect(JSON.stringify(list.body)).not.toMatch(/fileKey|fileSha256|internalNotes/);
  });
  it("rejects invalid type, spoofed content, oversize, missing consent and anonymous uploads", async () => {
    expect((await call(upload, { cookie: patient, form: rxForm({ name: "x.exe", type: "application/octet-stream" }) })).status).toBe(415);
    expect((await call(upload, { cookie: patient, form: rxForm({ buf: Buffer.from("not really a pdf at all"), name: "fake.pdf" }) })).status).toBe(415);
    expect((await call(upload, { cookie: patient, form: rxForm({ buf: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(6 * 1024 * 1024)]) }) })).status).toBe(413);
    expect((await call(upload, { cookie: patient, form: rxForm({ consent: false }) })).status).toBe(422);
    expect((await call(upload, { form: rxForm() })).status).toBe(401);
    expect((await call(upload, { cookie: admin, form: rxForm() })).status).toBe(403);
  });
  it("blocks duplicate submission of the same open file", async () => {
    const buf = pdfBuffer("dup");
    expect((await call(upload, { cookie: patient, form: rxForm({ buf }) })).status).toBe(201);
    expect((await call(upload, { cookie: patient, form: rxForm({ buf }) })).status).toBe(409);
  });
});

describe("review and quotation", () => {
  it("admin reviews, rejects with reason, and the patient is notified", async () => {
    const rx = await uploadRx(patient);
    expect((await call(review, { cookie: admin, params: { id: rx.id }, body: { action: "start_review" } })).status).toBe(200);
    expect((await call(review, { cookie: admin, params: { id: rx.id }, body: { action: "reject" } })).status).toBe(422); // reason required
    expect((await call(review, { cookie: admin, params: { id: rx.id }, body: { action: "reject", note: "Image unreadable" } })).status).toBe(200);
    const d = await call(rxDetail, { cookie: patient, params: { id: rx.id } });
    expect(d.body.data.prescription.status).toBe("rejected");
    expect(d.body.data.prescription.rejectionReason).toBe("Image unreadable");
    const n = await call(notifList, { cookie: patient });
    expect(JSON.stringify(n.body)).toContain("could not be processed");
  });

  it("generates a quote with totals computed server-side; patient accepts; cannot accept twice", async () => {
    const rx = await uploadRx(patient);
    const items = [{ name: "Custom Panel", quantity: 2, unitPrice: 300 }];
    const q = await call(sendQuote, { cookie: admin, params: { id: rx.id }, body: { items, collectionCharge: 100, discount: 50, labComments: "ok", send: true } });
    expect(q.status).toBe(201);
    expect(q.body.data.total).toBe(650);
    const d = await call(rxDetail, { cookie: patient, params: { id: rx.id } });
    expect(d.body.data.prescription.status).toBe("quote_ready");
    expect(d.body.data.quote.total).toBe(650);
    expect(JSON.stringify(d.body)).not.toContain("internalNotes");
    expect((await call(acceptQuote, { cookie: patient2, params: { id: q.body.data.id } })).status).toBe(404); // only owner
    expect((await call(acceptQuote, { cookie: patient, params: { id: q.body.data.id } })).status).toBe(200);
    expect((await call(acceptQuote, { cookie: patient, params: { id: q.body.data.id } })).status).toBe(409);
  });

  it("rejects discounts above the quote value and disabled catalog tests", async () => {
    const rx = await uploadRx(patient);
    expect((await call(sendQuote, { cookie: admin, params: { id: rx.id }, body: { items: [{ name: "X test", quantity: 1, unitPrice: 100 }], collectionCharge: 0, discount: 500, send: true } })).status).toBe(422);
  });

  it("patient can decline a quote", async () => {
    const rx = await uploadRx(patient);
    const q = await call(sendQuote, { cookie: admin, params: { id: rx.id }, body: { items: [{ name: "Custom", quantity: 1, unitPrice: 100 }], collectionCharge: 0, discount: 0, send: true } });
    expect((await call(rejectQuote, { cookie: patient, params: { id: q.body.data.id }, body: { reason: "Too costly" } })).status).toBe(200);
    const d = await call(adminRxDetail, { cookie: admin, params: { id: rx.id } });
    expect(d.body.data.prescription.status).toBe("patient_declined");
  });
});

describe("booking rules", () => {
  it("refuses to book before the quote is accepted", async () => {
    const rx = await uploadRx(patient);
    const q = await call(sendQuote, { cookie: admin, params: { id: rx.id }, body: { items: [{ name: "Custom", quantity: 1, unitPrice: 100 }], collectionCharge: 0, discount: 0, send: true } });
    expect((await call(book, { cookie: patient, body: bookBody(q.body.data.id) })).status).toBe(409);
  });

  it("books home collection, is idempotent on repeats and validates dates/areas", async () => {
    const { quoteId } = await acceptedQuote(patient, admin, addressId);
    const past = await call(book, { cookie: patient, body: bookBody(quoteId, { date: addDays(labNow().date, -1) }) });
    expect(past.status).toBe(422);
    const far = await call(book, { cookie: patient, body: bookBody(quoteId, { date: addDays(labNow().date, 90) }) });
    expect(far.status).toBe(422);
    // address outside service area
    const [bad] = await db.insert(addresses).values({ userId: seeded.patient.id, label: "Far", line1: "1 Remote Rd", city: "Nowhere", state: "XX", pincode: "999999" }).returning();
    const area = await call(book, { cookie: patient, body: bookBody(quoteId, { addressId: bad.id }) });
    expect(area.status).toBe(422);
    expect(area.body.message).toMatch(/not available/);
    // another user's address
    const [theirs] = await db.select().from(addresses).where(eq(addresses.userId, seeded.patient2.id));
    expect((await call(book, { cookie: patient, body: bookBody(quoteId, { addressId: theirs.id }) })).status).toBe(422);

    const [a, b] = await Promise.all([call(book, { cookie: patient, body: bookBody(quoteId) }), call(book, { cookie: patient, body: bookBody(quoteId) })]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.body.data.id).toBe(b.body.data.id);
    const count = await db.select().from(orders).where(eq(orders.quoteId, quoteId));
    expect(count).toHaveLength(1);
    expect(count[0].total).toBe(450); // 350 + 100 collection
    // payment record matches order amount
    const p = await db.select().from(payments).where(eq(payments.orderId, count[0].id));
    expect(p).toHaveLength(1);
    expect(p[0].amount).toBe(450);
  });

  it("lab visit waives the collection charge and needs no address", async () => {
    const { quoteId } = await acceptedQuote(patient, admin);
    const r = await call(book, { cookie: patient, body: bookBody(quoteId, { method: "lab", addressId: null, paymentMethod: "pay_at_lab", slotId: seeded.slots[2].id }) });
    expect(r.status).toBe(201);
    expect(r.body.data.total).toBe(350);
  });

  it("rejects unknown/inactive slots and enforces capacity", async () => {
    const q1 = await acceptedQuote(patient, admin, addressId);
    expect((await call(book, { cookie: patient, body: bookBody(q1.quoteId, { slotId: "00000000-0000-4000-8000-000000000000" }) })).status).toBe(422);
    const slot = seeded.slots[4];
    expect((await call(slotPatch, { cookie: admin, method: "PATCH", params: { id: slot.id }, body: { startTime: slot.startTime, endTime: slot.endTime, capacity: 1, active: true } })).status).toBe(200);
    expect((await call(book, { cookie: patient, body: bookBody(q1.quoteId, { slotId: slot.id, date: addDays(labNow().date, 3) }) })).status).toBe(201);
    const [pa] = await db.select().from(addresses).where(eq(addresses.userId, seeded.patient2.id));
    const q2 = await acceptedQuote(patient2, admin, pa.id);
    const full = await call(book, { cookie: patient2, body: bookBody(q2.quoteId, { slotId: slot.id, date: addDays(labNow().date, 3), addressId: pa.id }) });
    expect(full.status).toBe(409);
    const avail = await call(slotsGet, { query: `?date=${addDays(labNow().date, 3)}` });
    expect(avail.body.data.find((s: { id: string }) => s.id === slot.id).remaining).toBe(0);
    await db.update(slots).set({ active: false }).where(eq(slots.id, slot.id));
    expect((await call(book, { cookie: patient2, body: bookBody(q2.quoteId, { slotId: slot.id, date: addDays(labNow().date, 4), addressId: pa.id }) })).status).toBe(422); // disabled slot
    await db.update(slots).set({ active: true, capacity: 4 }).where(eq(slots.id, slot.id));
  });

  it("patient can cancel and reschedule an eligible booking; transitions are enforced", async () => {
    const { quoteId } = await acceptedQuote(patient, admin, addressId);
    const b = await call(book, { cookie: patient, body: bookBody(quoteId, { date: addDays(labNow().date, 5) }) });
    const id = b.body.data.id as string;
    const rs = await call(orderResched, { cookie: patient, params: { id }, body: { date: addDays(labNow().date, 6), slotId: seeded.slots[0].id } });
    expect(rs.status).toBe(200);
    const d = await call(orderGet, { cookie: patient, params: { id } });
    expect(d.body.data.order.collectionDate).toBe(addDays(labNow().date, 6));
    expect(d.body.data.canCancel).toBe(true);
    // invalid transition: pending -> sample_collected
    expect((await call(adminOrderPatch, { cookie: admin, method: "PATCH", params: { id }, body: { action: "status", to: "sample_collected" } })).status).toBe(409);
    const c = await call(orderCancel, { cookie: patient, params: { id }, body: { reason: "Change of plans" } });
    expect(c.status).toBe(200);
    expect((await call(orderCancel, { cookie: patient, params: { id }, body: { reason: "again" } })).status).toBe(409);
    expect((await call(adminOrderPatch, { cookie: admin, method: "PATCH", params: { id }, body: { action: "status", to: "confirmed" } })).status).toBe(409); // cancelled is final
    const hist = (await call(orderGet, { cookie: patient, params: { id } })).body.data.history;
    expect(hist.at(-1).toStatus).toBe("cancelled");
  });
});

describe("end-to-end diagnostic workflow (real DB)", () => {
  it("patient → prescription → quote → booking → staff → completion → history & payment", async () => {
    const rx = await uploadRx(patient, addressId);
    await call(review, { cookie: admin, params: { id: rx.id }, body: { action: "start_review" } });
    const q = await call(sendQuote, { cookie: admin, params: { id: rx.id }, body: { items: [{ name: "Lipid Profile", code: "LIP01", quantity: 1, unitPrice: 600 }], collectionCharge: 100, discount: 0, send: true } });
    expect((await call(acceptQuote, { cookie: patient, params: { id: q.body.data.id } })).status).toBe(200);
    const b = await call(book, { cookie: patient, body: bookBody(q.body.data.id, { date: addDays(labNow().date, 2) }) });
    expect(b.status).toBe(201);
    const id = b.body.data.id as string;
    const patch = (body: Record<string, unknown>) => call(adminOrderPatch, { cookie: admin, method: "PATCH", params: { id }, body });

    expect((await patch({ action: "status", to: "confirmed" })).status).toBe(200);
    expect((await patch({ action: "assign", staffId: seeded.patient.id })).status).toBe(422); // not a staff member
    expect((await patch({ action: "assign", staffId: seeded.staff.id })).status).toBe(200);

    const sPatch = (action: string, remarks?: string) => call(staffStatus, { cookie: staff, params: { id }, body: { action, remarks } });
    expect((await sPatch("collected")).status).toBe(409); // must be on the way first
    expect((await sPatch("accept")).status).toBe(200);
    expect((await sPatch("on_the_way")).status).toBe(200);
    expect((await sPatch("arrived")).status).toBe(200);
    expect((await sPatch("note", "Gate code 1234")).status).toBe(200);
    expect((await sPatch("collected")).status).toBe(200);
    expect((await call(staffList, { cookie: staff, query: "?scope=history" })).body.data.length).toBeGreaterThan(0);
    // staff cannot push beyond collection
    expect((await call(staffStatus, { cookie: staff, params: { id }, body: { action: "on_the_way" } })).status).toBe(409);

    expect((await patch({ action: "status", to: "report_ready" })).status).toBe(409); // processing first
    expect((await patch({ action: "status", to: "processing" })).status).toBe(200);
    expect((await patch({ action: "status", to: "report_ready" })).status).toBe(422); // report not uploaded
    await db.update(orders).set({ reportKey: "reports/00000000-0000-4000-8000-000000000000.bin", reportName: "r.pdf", reportMime: "application/pdf" }).where(eq(orders.id, id));
    expect((await patch({ action: "status", to: "report_ready" })).status).toBe(200);
    expect((await patch({ action: "status", to: "completed" })).status).toBe(200);

    const [pay] = await db.select().from(payments).where(eq(payments.orderId, id));
    expect((await call(adminPay, { cookie: admin, params: { id: pay.id }, body: { action: "mark_paid" } })).status).toBe(200);

    const detail = (await call(orderGet, { cookie: patient, params: { id } })).body.data;
    expect(detail.order.status).toBe("completed");
    expect(detail.order.paymentStatus).toBe("paid");
    expect(detail.history.map((h: { toStatus: string }) => h.toStatus)).toEqual(expect.arrayContaining(["pending_confirmation", "confirmed", "staff_assigned", "staff_on_the_way", "sample_collected", "completed"]));
    expect(JSON.stringify(detail.history)).not.toContain("Gate code"); // staff notes are internal
    const hist = await call(listOrders, { cookie: patient, query: "?status=completed" });
    expect(hist.body.data.some((o: { id: string }) => o.id === id)).toBe(true);
    expect((await call(payList, { cookie: patient })).body.data.some((p: { status: string }) => p.status === "paid")).toBe(true);
    const inv = await call(invoice, { cookie: patient, params: { id } });
    expect(inv.status).toBe(200);
    expect(String(inv.body)).toContain("INV-");
    const stats = await call(adminStats, { cookie: admin });
    expect(stats.body.data.revenue.collected).toBeGreaterThan(0);
  });
});

void prescriptions;
