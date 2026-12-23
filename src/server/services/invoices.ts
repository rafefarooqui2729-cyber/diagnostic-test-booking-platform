import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { invoices, orderItems, orders, slots, users } from "@/db/schema";
import { PAYMENT_METHOD_LABELS, labelOf } from "@/lib/constants";
import type { SessionUser } from "../auth";
import { ApiError, notFound } from "../http";
import { getLab } from "../settings";

export async function ensureInvoice(orderId: string) {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!o) throw notFound("Order");
  await db
    .insert(invoices)
    .values({ number: `INV-${o.reference.replace(/^DX-/, "")}`, orderId, userId: o.userId, total: o.total })
    .onConflictDoNothing();
  const [inv] = await db.select().from(invoices).where(eq(invoices.orderId, orderId));
  return inv;
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function invoiceHtml(user: SessionUser, orderId: string) {
  const isAdmin = user.role === "admin" || user.role === "super_admin";
  const [o] = await db.select().from(orders).where(isAdmin ? eq(orders.id, orderId) : and(eq(orders.id, orderId), eq(orders.userId, user.id)));
  if (!o) throw notFound("Order");
  if (o.status === "cancelled") throw new ApiError(409, "No invoice is available for a cancelled order");
  const inv = await ensureInvoice(orderId);
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const [patient] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, o.userId));
  const [slot] = await db.select().from(slots).where(eq(slots.id, o.slotId));
  const lab = await getLab();
  const rows = items.map((i) => `<tr><td>${esc(i.name)}${i.code ? ` <small>(${esc(i.code)})</small>` : ""}</td><td class="r">${i.quantity}</td><td class="r">₹${i.unitPrice}</td><td class="r">₹${i.quantity * i.unitPrice}</td></tr>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${esc(inv.number)}</title>
<style>body{font-family:system-ui,sans-serif;color:#0f172a;max-width:760px;margin:32px auto;padding:0 16px}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{padding:8px;border-bottom:1px solid #e2e8f0;text-align:left}.r{text-align:right}h1{margin:0;color:#0b3b6f}.muted{color:#64748b;font-size:14px}.tot td{font-weight:600}@media print{button{display:none}}</style></head><body>
<button onclick="window.print()">Print / Save as PDF</button>
<h1>${esc(lab.name)}</h1><p class="muted">${esc(lab.address)}<br>${esc(lab.phone)} · ${esc(lab.email)}</p>
<h2>Invoice ${esc(inv.number)}</h2>
<p class="muted">Order ${esc(o.reference)} · Issued ${inv.issuedAt.toISOString().slice(0, 10)}<br>Billed to: ${esc(patient.name)} (${esc(patient.email)})<br>
${o.method === "home" ? "Home collection" : "Laboratory visit"} on ${esc(o.collectionDate)} ${esc(slot.startTime)}–${esc(slot.endTime)}</p>
<table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Amount</th></tr></thead><tbody>${rows}
<tr><td colspan="3" class="r">Subtotal</td><td class="r">₹${o.subtotal}</td></tr>
<tr><td colspan="3" class="r">Collection charge</td><td class="r">₹${o.collectionCharge}</td></tr>
<tr><td colspan="3" class="r">Discount</td><td class="r">−₹${o.discount}</td></tr>
<tr class="tot"><td colspan="3" class="r">Total</td><td class="r">₹${o.total}</td></tr></tbody></table>
<p>Payment method: ${esc(PAYMENT_METHOD_LABELS[o.paymentMethod])}<br>Payment status: <strong>${esc(labelOf(o.paymentStatus))}</strong></p>
<p class="muted">This document is a billing record for diagnostic services booked on the basis of a doctor's prescription. It is not a medical report.</p>
</body></html>`;
}
