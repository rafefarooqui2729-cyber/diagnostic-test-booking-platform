import { createHmac, timingSafeEqual } from "crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { orders, payments, webhookEvents } from "@/db/schema";
import type { PaymentStatus } from "@/lib/constants";
import type { SessionUser } from "../auth";
import { config } from "../config";
import { ApiError, notFound } from "../http";
import { audit, notify, notifyAdmins } from "../notify";
import { makeRef } from "../util";
import { ensureInvoice } from "./invoices";

export function hmacHex(secret: string, payload: string) {
  return createHmac("sha256", secret).update(payload).digest("hex");
}
export function safeEqualHex(a: string, b: string) {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

async function razorpay<T>(path: string, body: unknown): Promise<T> {
  const { keyId, keySecret } = config.razorpay;
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64") },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    console.error("[razorpay] request failed", res.status);
    throw new ApiError(502, "The payment provider rejected the request. Please try again.");
  }
  return (await res.json()) as T;
}

export async function initiateOnlinePayment(user: SessionUser, orderId: string, ip: string) {
  if (!config.razorpay.enabled) throw new ApiError(503, "Online payment is not configured for this laboratory");
  const [o] = await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, user.id)));
  if (!o) throw notFound("Order");
  if (o.paymentMethod !== "online") throw new ApiError(409, "This order is not set up for online payment");
  if (["cancelled", "completed"].includes(o.status)) throw new ApiError(409, "This order is closed");
  if (o.paymentStatus === "paid") throw new ApiError(409, "This order is already paid");

  const [existing] = await db.select().from(payments).where(and(eq(payments.orderId, o.id), eq(payments.status, "initiated")));
  if (existing?.providerOrderId && existing.amount === o.total) {
    return { keyId: config.razorpay.keyId, providerOrderId: existing.providerOrderId, amount: o.total * 100, currency: "INR", paymentId: existing.id, reference: o.reference };
  }
  const rp = await razorpay<{ id: string }>("/orders", { amount: o.total * 100, currency: "INR", receipt: o.reference });
  const [p] = await db.transaction(async (tx) => {
    if (existing) await tx.update(payments).set({ status: "cancelled" }).where(eq(payments.id, existing.id));
    const ins = await tx
      .insert(payments)
      .values({ reference: makeRef("PAY"), orderId: o.id, userId: user.id, method: "online", provider: "razorpay", status: "initiated", amount: o.total, providerOrderId: rp.id })
      .returning();
    await tx.update(orders).set({ paymentStatus: "initiated" }).where(eq(orders.id, o.id));
    return ins;
  });
  await audit(user, "payment.initiate", "payment", p.id, { orderRef: o.reference }, ip);
  return { keyId: config.razorpay.keyId, providerOrderId: rp.id, amount: o.total * 100, currency: "INR", paymentId: p.id, reference: o.reference };
}

async function setPaymentStatus(paymentId: string, orderId: string, status: PaymentStatus, extra: Partial<typeof payments.$inferInsert> = {}) {
  await db.transaction(async (tx) => {
    await tx.update(payments).set({ status, ...extra }).where(eq(payments.id, paymentId));
    await tx.update(orders).set({ paymentStatus: status }).where(eq(orders.id, orderId));
  });
}

export async function markPaid(paymentId: string, providerPaymentId?: string | null, recordedBy?: string | null) {
  const [p] = await db.select().from(payments).where(eq(payments.id, paymentId));
  if (!p) throw notFound("Payment");
  if (p.status === "paid") return p; // idempotent
  if (!["pending", "initiated", "failed"].includes(p.status)) throw new ApiError(409, `Payment in status "${p.status}" cannot be marked paid`);
  const [o] = await db.select().from(orders).where(eq(orders.id, p.orderId));
  if (o.status === "cancelled") throw new ApiError(409, "Order is cancelled");
  if (p.amount !== o.total) throw new ApiError(409, "Payment amount does not match the order amount");
  await setPaymentStatus(p.id, p.orderId, "paid", { paidAt: new Date(), providerPaymentId: providerPaymentId ?? p.providerPaymentId, recordedBy: recordedBy ?? null, failureReason: null });
  await ensureInvoice(p.orderId);
  await notify(p.userId, { type: "payment", title: "Payment received", message: `Payment for ${o.reference} was recorded successfully.`, link: `/dashboard/orders/${p.orderId}` });
  return { ...p, status: "paid" as const };
}

export async function markFailed(paymentId: string, reason: string) {
  const [p] = await db.select().from(payments).where(eq(payments.id, paymentId));
  if (!p || p.status === "paid") return;
  const [o] = await db.select().from(orders).where(eq(orders.id, p.orderId));
  await setPaymentStatus(p.id, p.orderId, "failed", { failureReason: reason.slice(0, 300) });
  await notify(p.userId, { type: "payment", title: "Payment failed", message: `Payment for ${o.reference} did not go through. You can retry from the order page.`, link: `/dashboard/orders/${p.orderId}` });
  await notifyAdmins({ type: "payment", title: "Payment failed", message: `A payment attempt failed for ${o.reference}.`, link: `/admin/orders/${p.orderId}` });
}

export async function verifyOnlinePayment(user: SessionUser, input: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }, ip: string) {
  if (!config.razorpay.enabled) throw new ApiError(503, "Online payment is not configured");
  const [p] = await db.select().from(payments).where(and(eq(payments.providerOrderId, input.razorpay_order_id), eq(payments.userId, user.id)));
  if (!p) throw notFound("Payment");
  if (p.status === "paid") return p;
  const expected = hmacHex(config.razorpay.keySecret, `${input.razorpay_order_id}|${input.razorpay_payment_id}`);
  if (!safeEqualHex(expected, input.razorpay_signature)) {
    await audit(user, "payment.invalid_signature", "payment", p.id, {}, ip);
    throw new ApiError(400, "Payment signature verification failed");
  }
  const paid = await markPaid(p.id, input.razorpay_payment_id);
  await audit(user, "payment.verified", "payment", p.id, {}, ip);
  return paid;
}

export async function reportClientFailure(user: SessionUser, providerOrderId: string, reason: string) {
  const [p] = await db.select().from(payments).where(and(eq(payments.providerOrderId, providerOrderId), eq(payments.userId, user.id)));
  if (!p) throw notFound("Payment");
  if (p.status === "initiated") await markFailed(p.id, reason || "Payment failed");
}

interface RzpEvent {
  event: string;
  payload?: {
    payment?: { entity?: { id: string; order_id?: string; amount?: number; error_description?: string } };
    refund?: { entity?: { payment_id?: string; amount?: number } };
  };
}

export async function handleWebhook(rawBody: string, signature: string | null, eventId: string | null) {
  const secret = config.razorpay.webhookSecret;
  if (!secret) throw new ApiError(503, "Webhook secret is not configured");
  if (!signature || !safeEqualHex(hmacHex(secret, rawBody), signature)) throw new ApiError(400, "Invalid webhook signature");
  let ev: RzpEvent;
  try {
    ev = JSON.parse(rawBody) as RzpEvent;
  } catch {
    throw new ApiError(400, "Invalid payload");
  }
  if (typeof ev.event !== "string" || !ev.event) throw new ApiError(400, "Invalid payload");
  const id = eventId || hmacHex(secret, rawBody);
  // Atomically claim the event before processing so concurrent duplicate deliveries cannot double-apply.
  const claimed = await db
    .insert(webhookEvents)
    .values({ provider: "razorpay", eventId: id, eventType: ev.event })
    .onConflictDoNothing()
    .returning({ id: webhookEvents.id });
  if (!claimed.length) return { duplicate: true };

  try {
    const pay = ev.payload?.payment?.entity;
    if (pay?.order_id && (ev.event === "payment.captured" || ev.event === "order.paid" || ev.event === "payment.failed")) {
      const [p] = await db.select().from(payments).where(eq(payments.providerOrderId, pay.order_id));
      if (p) {
        if (ev.event === "payment.failed") await markFailed(p.id, pay.error_description || "Payment failed");
        else if (pay.amount !== p.amount * 100) {
          await notifyAdmins({ type: "payment", title: "Payment amount mismatch", message: `Webhook amount did not match payment ${p.reference}. Manual review required.`, link: `/admin/orders/${p.orderId}` });
        } else await markPaid(p.id, pay.id);
      }
    } else if (ev.event === "refund.processed" && ev.payload?.refund?.entity?.payment_id) {
      const r = ev.payload.refund.entity;
      const [p] = await db.select().from(payments).where(eq(payments.providerPaymentId, r.payment_id!));
      if (p) {
        const refunded = Math.min(p.amount, Math.max(p.refundedAmount, Math.round((r.amount ?? 0) / 100)));
        await setPaymentStatus(p.id, p.orderId, refunded >= p.amount ? "refunded" : "partially_refunded", { refundedAmount: refunded });
      }
    }
  } catch (e) {
    // Release the claim on processing failure so a legitimate redelivery can succeed.
    await db.delete(webhookEvents).where(and(eq(webhookEvents.provider, "razorpay"), eq(webhookEvents.eventId, id)));
    throw e;
  }
  return { duplicate: false };
}

export async function recordOfflinePayment(admin: SessionUser, paymentId: string, action: "mark_paid" | "mark_failed", ip: string) {
  const [p] = await db.select().from(payments).where(eq(payments.id, paymentId));
  if (!p) throw notFound("Payment");
  if (p.method === "online") throw new ApiError(409, "Online payments are confirmed by the payment provider only");
  if (action === "mark_paid") await markPaid(p.id, null, admin.id);
  else await markFailed(p.id, "Marked failed by laboratory");
  await audit(admin, `payment.${action}`, "payment", p.id, {}, ip);
}

export async function refundPayment(admin: SessionUser, paymentId: string, amount: number, reason: string, ip: string) {
  const [p] = await db.select().from(payments).where(eq(payments.id, paymentId));
  if (!p) throw notFound("Payment");
  if (!["paid", "partially_refunded", "refund_initiated"].includes(p.status)) throw new ApiError(409, "Only paid payments can be refunded");
  const remaining = p.amount - p.refundedAmount;
  if (amount < 1 || amount > remaining) throw new ApiError(422, `Refund must be between ₹1 and ₹${remaining}`, [{ field: "amount", message: "Invalid amount" }]);
  const newRefunded = p.refundedAmount + amount;
  let status: PaymentStatus = newRefunded >= p.amount ? "refunded" : "partially_refunded";
  if (p.method === "online" && p.provider === "razorpay" && p.providerPaymentId) {
    if (!config.razorpay.enabled) throw new ApiError(503, "Online payment provider is not configured");
    await razorpay(`/payments/${p.providerPaymentId}/refund`, { amount: amount * 100, notes: { reference: p.reference } });
    status = "refund_initiated"; // final state arrives via webhook
  }
  await setPaymentStatus(p.id, p.orderId, status, { refundedAmount: newRefunded, refundReason: reason });
  await audit(admin, "payment.refund", "payment", p.id, { amount, status }, ip);
  await notify(p.userId, { type: "payment", title: "Refund processed", message: `A refund of ₹${amount} was ${status === "refund_initiated" ? "initiated" : "recorded"} for payment ${p.reference}.`, link: `/dashboard/payments` });
  return status;
}

export async function patientPayments(userId: string) {
  return db
    .select({ id: payments.id, reference: payments.reference, orderId: payments.orderId, orderRef: orders.reference, method: payments.method, status: payments.status, amount: payments.amount, refundedAmount: payments.refundedAmount, paidAt: payments.paidAt, createdAt: payments.createdAt })
    .from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .where(eq(payments.userId, userId))
    .orderBy(desc(payments.createdAt))
    .limit(100);
}

export const sumPaid = sql<number>`coalesce(sum(${payments.amount} - ${payments.refundedAmount}) filter (where ${payments.status} in ('paid','partially_refunded','refund_initiated')),0)::int`;
