import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { addresses, orders, payments } from "@/db/schema";
import { POST as book } from "@/app/api/v1/orders/route";
import { POST as verify } from "@/app/api/v1/payments/verify/route";
import { POST as failed } from "@/app/api/v1/payments/failed/route";
import { POST as webhook } from "@/app/api/v1/payments/webhook/route";
import { POST as adminPay } from "@/app/api/v1/admin/payments/[id]/route";
import { PATCH as adminOrder } from "@/app/api/v1/admin/orders/[id]/route";
import { hmacHex } from "@/server/services/payments";
import { resetDatabase, seedDemo } from "@/server/seed";
import { addDays, labNow } from "@/server/util";
import { acceptedQuote, call, loginAs } from "./helpers";

let seeded: Awaited<ReturnType<typeof seedDemo>>;
let patient: string, admin: string;
const KEY_SECRET = "unit-test-key-secret";
const WH_SECRET = "unit-test-webhook-secret";
let n = 0;

beforeAll(async () => {
  await resetDatabase();
  seeded = await seedDemo();
  patient = await loginAs("patient@example.com");
  admin = await loginAs("admin@example.com");
});
afterAll(async () => {
  await pool.end();
});

/** Creates an online order and a payment row that mimics a successfully created provider order (no external call). */
async function onlineOrder() {
  const addr = (await db.select().from(addresses).where(eq(addresses.userId, seeded.patient.id)))[0];
  const { quoteId } = await acceptedQuote(patient, admin, addr.id);
  const r = await call(book, { cookie: patient, body: { quoteId, method: "home", date: addDays(labNow().date, 7 + (n % 5)), slotId: seeded.slots[n++ % 4].id, addressId: addr.id, phone: "9000000000", paymentMethod: "online" } });
  expect(r.status).toBe(201);
  const orderId = r.body.data.id as string;
  const providerOrderId = `order_test_${n}_${Date.now()}`;
  const [p] = await db.insert(payments).values({ reference: `PAY-T-${n}-${Date.now()}`, orderId, userId: seeded.patient.id, method: "online", provider: "razorpay", status: "initiated", amount: r.body.data.total, providerOrderId }).returning();
  await db.update(orders).set({ paymentStatus: "initiated" }).where(eq(orders.id, orderId));
  return { orderId, providerOrderId, payment: p, total: r.body.data.total as number };
}
const signed = (orderId: string, paymentId: string) => ({ razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: hmacHex(KEY_SECRET, `${orderId}|${paymentId}`) });
const whBody = (event: string, orderId: string, amountPaise: number, payId = "pay_abc12345") => JSON.stringify({ event, payload: { payment: { entity: { id: payId, order_id: orderId, amount: amountPaise } } } });
const wh = (raw: string, id: string, sig = hmacHex(WH_SECRET, raw)) => call(webhook, { headers: { "x-razorpay-signature": sig, "x-razorpay-event-id": id }, body: undefined, form: undefined, method: "POST" }).catch(() => null) ?? raw;

async function sendWebhook(raw: string, eventId: string, sig?: string) {
  const res = await webhook(new Request("http://localhost/api/v1/payments/webhook", { method: "POST", body: raw, headers: { "x-razorpay-signature": sig ?? hmacHex(WH_SECRET, raw), "x-razorpay-event-id": eventId } }), { params: Promise.resolve({}) });
  return { status: res.status, body: await res.json() };
}
void wh;

describe("online payments", () => {
  it("verifies a valid signature server-side and marks the order paid", async () => {
    const o = await onlineOrder();
    const r = await call(verify, { cookie: patient, body: signed(o.providerOrderId, "pay_valid_0001") });
    expect(r.status).toBe(200);
    const [row] = await db.select().from(orders).where(eq(orders.id, o.orderId));
    expect(row.paymentStatus).toBe("paid");
    const again = await call(verify, { cookie: patient, body: signed(o.providerOrderId, "pay_valid_0001") });
    expect(again.status).toBe(200); // idempotent
  });

  it("rejects an invalid signature and does not mark paid", async () => {
    const o = await onlineOrder();
    const r = await call(verify, { cookie: patient, body: { razorpay_order_id: o.providerOrderId, razorpay_payment_id: "pay_forged_01", razorpay_signature: "f".repeat(64) } });
    expect(r.status).toBe(400);
    const [row] = await db.select().from(orders).where(eq(orders.id, o.orderId));
    expect(row.paymentStatus).toBe("initiated");
  });

  it("another user cannot verify someone else's payment", async () => {
    const o = await onlineOrder();
    const other = await loginAs("patient2@example.com");
    expect((await call(verify, { cookie: other, body: signed(o.providerOrderId, "pay_valid_0002") })).status).toBe(404);
  });

  it("records failed payments", async () => {
    const o = await onlineOrder();
    expect((await call(failed, { cookie: patient, body: { razorpay_order_id: o.providerOrderId, reason: "Card declined" } })).status).toBe(200);
    const [row] = await db.select().from(payments).where(eq(payments.id, o.payment.id));
    expect(row.status).toBe("failed");
  });

  it("refuses payments whose amount no longer matches the order", async () => {
    const o = await onlineOrder();
    await db.update(payments).set({ amount: o.total - 50 }).where(eq(payments.id, o.payment.id));
    const r = await call(verify, { cookie: patient, body: signed(o.providerOrderId, "pay_valid_0003") });
    expect(r.status).toBe(409);
    const [row] = await db.select().from(orders).where(eq(orders.id, o.orderId));
    expect(row.paymentStatus).not.toBe("paid");
  });
});

describe("webhooks", () => {
  it("rejects bad signatures", async () => {
    const o = await onlineOrder();
    const raw = whBody("payment.captured", o.providerOrderId, o.total * 100);
    expect((await sendWebhook(raw, "evt_bad", "0".repeat(64))).status).toBe(400);
  });

  it("processes a captured event once and ignores duplicates", async () => {
    const o = await onlineOrder();
    const raw = whBody("payment.captured", o.providerOrderId, o.total * 100);
    const first = await sendWebhook(raw, "evt_dup_1");
    expect(first.status).toBe(200);
    expect(first.body.message).toBe("Processed");
    const dup = await sendWebhook(raw, "evt_dup_1");
    expect(dup.body.message).toMatch(/Duplicate/);
    const rows = await db.execute(`select count(*)::int c from webhook_events where event_id = 'evt_dup_1'`);
    expect((rows.rows[0] as { c: number }).c).toBe(1);
    const [row] = await db.select().from(orders).where(eq(orders.id, o.orderId));
    expect(row.paymentStatus).toBe("paid");
  });

  it("does not mark paid on an amount mismatch", async () => {
    const o = await onlineOrder();
    await sendWebhook(whBody("payment.captured", o.providerOrderId, 100), "evt_mismatch");
    const [row] = await db.select().from(orders).where(eq(orders.id, o.orderId));
    expect(row.paymentStatus).toBe("initiated");
  });

  it("handles payment.failed events", async () => {
    const o = await onlineOrder();
    await sendWebhook(whBody("payment.failed", o.providerOrderId, o.total * 100), "evt_fail");
    const [row] = await db.select().from(orders).where(eq(orders.id, o.orderId));
    expect(row.paymentStatus).toBe("failed");
  });
});

describe("offline payments and refunds", () => {
  it("only admins can refund; partial then full refund statuses; over-refund blocked", async () => {
    const o = await onlineOrder();
    await call(verify, { cookie: patient, body: signed(o.providerOrderId, "pay_valid_0009") });
    // use an offline-style refund path: switch method so no provider call is made
    await db.update(payments).set({ method: "cash_on_collection", provider: null, providerPaymentId: null }).where(eq(payments.id, o.payment.id));
    expect((await call(adminPay, { cookie: patient, params: { id: o.payment.id }, body: { action: "refund", amount: 10, reason: "x y z" } })).status).toBe(403);
    expect((await call(adminPay, { cookie: admin, params: { id: o.payment.id }, body: { action: "refund", amount: 100, reason: "Partial goodwill" } })).status).toBe(200);
    let [p] = await db.select().from(payments).where(eq(payments.id, o.payment.id));
    expect(p.status).toBe("partially_refunded");
    expect((await call(adminPay, { cookie: admin, params: { id: o.payment.id }, body: { action: "refund", amount: o.total, reason: "too much" } })).status).toBe(422);
    expect((await call(adminPay, { cookie: admin, params: { id: o.payment.id }, body: { action: "refund", amount: o.total - 100, reason: "Rest" } })).status).toBe(200);
    [p] = await db.select().from(payments).where(eq(payments.id, o.payment.id));
    expect(p.status).toBe("refunded");
  });

  it("cancelling a paid order initiates a refund", async () => {
    const o = await onlineOrder();
    await call(verify, { cookie: patient, body: signed(o.providerOrderId, "pay_valid_0010") });
    await call(adminOrder, { cookie: admin, method: "PATCH", params: { id: o.orderId }, body: { action: "status", to: "cancelled", remarks: "Lab cancelled" } });
    const [p] = await db.select().from(payments).where(eq(payments.id, o.payment.id));
    expect(p.status).toBe("refund_initiated");
  });
});
