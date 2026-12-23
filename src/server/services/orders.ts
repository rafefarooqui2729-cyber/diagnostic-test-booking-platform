import { and, desc, eq, gte, ilike, inArray, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  addresses, orderItems, orders, orderStatusHistory, payments, prescriptions, quoteItems, quotes,
  serviceAreas, slots, tests, users,
} from "@/db/schema";
import {
  ORDER_TRANSITIONS, PATIENT_CANCELLABLE, RESCHEDULABLE, labelOf, COLLECTION_METHODS, PAYMENT_METHODS,
  type OrderStatus, type PaymentStatus,
} from "@/lib/constants";
import type { SessionUser } from "../auth";
import { config } from "../config";
import { ApiError, notFound, pageMeta } from "../http";
import { audit, notify, notifyAdmins } from "../notify";
import { getPaymentSettings } from "../settings";
import { addDays, escapeLike, labEpochMinutes, labNow, labNowEpochMinutes, makeRef } from "../util";
import { dateSchema, phoneSchema, text, uuidSchema } from "../validators";

export const bookingSchema = z.object({
  quoteId: uuidSchema,
  method: z.enum(COLLECTION_METHODS),
  date: dateSchema,
  slotId: uuidSchema,
  addressId: uuidSchema.nullable().optional(),
  phone: phoneSchema,
  instructions: text(500).optional().or(z.literal("")),
  paymentMethod: z.enum(PAYMENT_METHODS),
});
export type BookingInput = z.infer<typeof bookingSchema>;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// --------------------------------------------------------------- slots
function assertBookableTime(date: string, startTime: string) {
  const today = labNow().date;
  if (date < today) throw new ApiError(422, "Bookings cannot be made in the past", [{ field: "date", message: "Date is in the past" }]);
  if (date > addDays(today, config.bookingMaxAdvanceDays)) {
    throw new ApiError(422, `Bookings can be made up to ${config.bookingMaxAdvanceDays} days in advance`, [{ field: "date", message: "Too far ahead" }]);
  }
  if (labEpochMinutes(date, startTime) < labNowEpochMinutes() + config.bookingLeadHours * 60) {
    throw new ApiError(422, `This time slot is no longer available (bookings need ${config.bookingLeadHours}h notice)`, [{ field: "slotId", message: "Slot unavailable" }]);
  }
}

export async function slotAvailability(date: string) {
  const today = labNow().date;
  const all = await db.select().from(slots).where(eq(slots.active, true)).orderBy(slots.startTime);
  const counts = await db
    .select({ slotId: orders.slotId, c: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(eq(orders.collectionDate, date), ne(orders.status, "cancelled")))
    .groupBy(orders.slotId);
  const tooEarly = date < today || date > addDays(today, config.bookingMaxAdvanceDays);
  return all.map((s) => {
    const booked = counts.find((c) => c.slotId === s.id)?.c ?? 0;
    const timeOk = !tooEarly && labEpochMinutes(date, s.startTime) >= labNowEpochMinutes() + config.bookingLeadHours * 60;
    return { id: s.id, startTime: s.startTime, endTime: s.endTime, capacity: s.capacity, booked, remaining: Math.max(0, s.capacity - booked), bookable: timeOk && booked < s.capacity };
  });
}

async function lockAndCountSlot(tx: Tx, date: string, slotId: string, excludeOrderId?: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${date + ":" + slotId}))`);
  const conds = [eq(orders.collectionDate, date), eq(orders.slotId, slotId), ne(orders.status, "cancelled")];
  if (excludeOrderId) conds.push(ne(orders.id, excludeOrderId));
  const [{ c }] = await tx.select({ c: sql<number>`count(*)::int` }).from(orders).where(and(...conds));
  return c;
}

// --------------------------------------------------------------- booking
export async function createOrder(user: SessionUser, input: BookingInput, ip: string) {
  const payCfg = await getPaymentSettings();
  if (!payCfg[input.paymentMethod]) throw new ApiError(422, "Selected payment method is not available", [{ field: "paymentMethod", message: "Unavailable" }]);
  if (input.paymentMethod === "online" && !config.razorpay.enabled) throw new ApiError(422, "Online payment is not configured", [{ field: "paymentMethod", message: "Unavailable" }]);

  const result = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ q: quotes, rx: prescriptions })
      .from(quotes)
      .innerJoin(prescriptions, eq(prescriptions.id, quotes.prescriptionId))
      .where(and(eq(quotes.id, input.quoteId), eq(prescriptions.userId, user.id)))
      .for("update", { of: quotes });
    if (!row) throw notFound("Quotation");

    const [existing] = await tx.select().from(orders).where(eq(orders.quoteId, row.q.id));
    if (existing) return { order: existing, duplicate: true };

    if (row.q.status !== "accepted" || row.rx.status !== "patient_accepted") throw new ApiError(409, "Accept the quotation before booking");

    const [slot] = await tx.select().from(slots).where(and(eq(slots.id, input.slotId), eq(slots.active, true)));
    if (!slot) throw new ApiError(422, "Selected time slot is unavailable", [{ field: "slotId", message: "Unavailable" }]);
    assertBookableTime(input.date, slot.startTime);

    const items = await tx.select().from(quoteItems).where(eq(quoteItems.quoteId, row.q.id));
    const ids = items.map((i) => i.testId).filter((x): x is string => !!x);
    const catalog = ids.length ? await tx.select().from(tests).where(inArray(tests.id, ids)) : [];
    for (const i of items) {
      if (!i.testId) continue;
      const t = catalog.find((c) => c.id === i.testId);
      if (!t || !t.active || !t.available || t.deletedAt) throw new ApiError(422, `"${i.name}" is no longer available. Please contact the laboratory.`);
      if (input.method === "home" && !t.homeCollection) throw new ApiError(422, `"${t.name}" requires a laboratory visit`);
    }

    let snapshot: Record<string, string> | null = null;
    if (input.method === "home") {
      if (!input.addressId) throw new ApiError(422, "Select a collection address", [{ field: "addressId", message: "Required" }]);
      const [addr] = await tx.select().from(addresses).where(and(eq(addresses.id, input.addressId), eq(addresses.userId, user.id), isNull(addresses.deletedAt)));
      if (!addr) throw new ApiError(422, "Address not found", [{ field: "addressId", message: "Invalid address" }]);
      const [area] = await tx.select().from(serviceAreas).where(and(eq(serviceAreas.pincode, addr.pincode), eq(serviceAreas.active, true)));
      if (!area) throw new ApiError(422, `Home collection is not available for pincode ${addr.pincode}`, [{ field: "addressId", message: "Not serviceable" }]);
      snapshot = { label: addr.label, line1: addr.line1, line2: addr.line2 ?? "", city: addr.city, state: addr.state, pincode: addr.pincode, area: area.area };
    }

    const booked = await lockAndCountSlot(tx, input.date, input.slotId);
    if (booked >= slot.capacity) throw new ApiError(409, "This time slot is fully booked", [{ field: "slotId", message: "Slot full" }]);

    const subtotal = row.q.subtotal;
    const collectionCharge = input.method === "home" ? row.q.collectionCharge : 0;
    const discount = Math.min(row.q.discount, subtotal + collectionCharge);
    const total = subtotal + collectionCharge - discount;

    const [order] = await tx
      .insert(orders)
      .values({
        reference: makeRef("DX"),
        userId: user.id,
        prescriptionId: row.rx.id,
        quoteId: row.q.id,
        method: input.method,
        slotId: slot.id,
        collectionDate: input.date,
        addressId: input.method === "home" ? input.addressId : null,
        addressSnapshot: snapshot,
        contactPhone: input.phone,
        instructions: input.instructions || null,
        status: "pending_confirmation",
        subtotal,
        collectionCharge,
        discount,
        total,
        paymentMethod: input.paymentMethod,
        paymentStatus: "pending",
      })
      .returning();
    await tx.insert(orderItems).values(items.map((i) => ({ orderId: order.id, testId: i.testId, name: i.name, code: i.code, quantity: i.quantity, unitPrice: i.unitPrice, preparation: i.preparation })));
    await tx.insert(orderStatusHistory).values({ orderId: order.id, fromStatus: null, toStatus: "pending_confirmation", changedBy: user.id, remarks: "Booking placed" });
    if (input.paymentMethod !== "online") {
      await tx.insert(payments).values({ reference: makeRef("PAY"), orderId: order.id, userId: user.id, method: input.paymentMethod, status: "pending", amount: total });
    }
    await tx.update(prescriptions).set({ status: "converted_to_order" }).where(eq(prescriptions.id, row.rx.id));
    return { order, duplicate: false };
  });

  if (!result.duplicate) {
    const o = result.order;
    await audit(user, "order.create", "order", o.id, { reference: o.reference, total: o.total }, ip);
    await notify(user.id, { type: "order", title: "Booking placed", message: `Booking ${o.reference} was placed and is awaiting confirmation.`, link: `/dashboard/orders/${o.id}` });
    await notifyAdmins({ type: "order", title: "New booking", message: `Booking ${o.reference} needs confirmation.`, link: `/admin/orders/${o.id}` });
  }
  return result;
}

// --------------------------------------------------------------- status machine
const STATUS_NOTICE: Partial<Record<OrderStatus, string>> = {
  confirmed: "Your booking has been confirmed.",
  staff_assigned: "A collection professional has been assigned to your booking.",
  collection_scheduled: "Your collection has been scheduled.",
  staff_on_the_way: "Our collection professional is on the way.",
  sample_collected: "Your sample has been collected.",
  processing: "Your sample is being processed.",
  report_ready: "Your report is ready to view.",
  completed: "Your order is complete.",
  cancelled: "Your booking has been cancelled.",
  collection_failed: "We could not complete the collection. We will contact you to reschedule.",
};

interface TransitionOpts {
  remarks?: string;
  visible?: boolean;
  ip?: string;
  skipNotify?: boolean;
}

export async function changeStatus(actor: SessionUser, orderId: string, to: OrderStatus, opts: TransitionOpts = {}) {
  const updated = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!o) throw notFound("Order");
    if (!ORDER_TRANSITIONS[o.status].includes(to)) {
      throw new ApiError(409, `Cannot change order from "${labelOf(o.status)}" to "${labelOf(to)}"`);
    }
    if (to === "staff_assigned" && !o.staffId) throw new ApiError(422, "Assign a staff member first");
    if (to === "staff_on_the_way" && !o.staffId) throw new ApiError(422, "Assign a staff member first");
    if (to === "report_ready" && !o.reportKey) throw new ApiError(422, "Upload the report before marking it ready");
    if ((to === "cancelled" || to === "collection_failed") && !opts.remarks?.trim()) {
      throw new ApiError(422, "A reason is required", [{ field: "remarks", message: "Required" }]);
    }
    const set: Partial<typeof orders.$inferInsert> = { status: to };
    if (to === "cancelled") {
      set.cancelReason = opts.remarks;
      // payment consequences
      const pays = await tx.select().from(payments).where(eq(payments.orderId, o.id));
      let ps: PaymentStatus = o.paymentStatus;
      for (const p of pays) {
        if (p.status === "paid") {
          await tx.update(payments).set({ status: "refund_initiated", refundReason: "Order cancelled" }).where(eq(payments.id, p.id));
          ps = "refund_initiated";
        } else if (p.status === "pending" || p.status === "initiated") {
          await tx.update(payments).set({ status: "cancelled" }).where(eq(payments.id, p.id));
          ps = "cancelled";
        }
      }
      set.paymentStatus = ps;
    }
    const [u] = await tx.update(orders).set(set).where(eq(orders.id, o.id)).returning();
    await tx.insert(orderStatusHistory).values({ orderId: o.id, fromStatus: o.status, toStatus: to, changedBy: actor.id, remarks: opts.remarks || null, visibleToPatient: opts.visible ?? true });
    return { order: u, from: o.status };
  });
  await audit(actor, "order.status", "order", orderId, { from: updated.from, to, reference: updated.order.reference }, opts.ip);
  if (!opts.skipNotify && STATUS_NOTICE[to]) {
    const msg = `${STATUS_NOTICE[to]} (${updated.order.reference})`;
    if (actor.id !== updated.order.userId) await notify(updated.order.userId, { type: "order", title: `Order ${labelOf(to)}`, message: msg, link: `/dashboard/orders/${orderId}` });
    if (to === "report_ready") await notify(updated.order.userId, { type: "report", title: "Report available", message: `The report for ${updated.order.reference} is available to download.`, link: `/dashboard/orders/${orderId}` });
    if (to === "collection_failed") await notifyAdmins({ type: "order", title: "Collection failed", message: `Collection failed for ${updated.order.reference}: ${opts.remarks}`, link: `/admin/orders/${orderId}` });
    if (to === "cancelled" && actor.role === "patient") await notifyAdmins({ type: "order", title: "Booking cancelled by patient", message: `${updated.order.reference} was cancelled.`, link: `/admin/orders/${orderId}` });
  }
  return updated.order;
}

async function slotForOrder(o: { slotId: string }) {
  const [s] = await db.select().from(slots).where(eq(slots.id, o.slotId));
  return s;
}

export async function cancelOrderByPatient(user: SessionUser, id: string, reason: string, ip: string) {
  const [o] = await db.select().from(orders).where(and(eq(orders.id, id), eq(orders.userId, user.id)));
  if (!o) throw notFound("Order");
  if (!PATIENT_CANCELLABLE.includes(o.status)) throw new ApiError(409, "This order can no longer be cancelled online. Please contact support.");
  const slot = await slotForOrder(o);
  const hoursLeft = (labEpochMinutes(o.collectionDate, slot.startTime) - labNowEpochMinutes()) / 60;
  if (hoursLeft < config.cancellationCutoffHours) {
    throw new ApiError(409, `Orders can be cancelled up to ${config.cancellationCutoffHours} hours before the slot. Please contact support.`);
  }
  return changeStatus(user, id, "cancelled", { remarks: reason, ip });
}

export async function rescheduleOrder(actor: SessionUser, id: string, date: string, slotId: string, remarks: string | undefined, ip: string) {
  const isAdmin = actor.role === "admin" || actor.role === "super_admin";
  const result = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(orders).where(isAdmin ? eq(orders.id, id) : and(eq(orders.id, id), eq(orders.userId, actor.id))).for("update");
    if (!o) throw notFound("Order");
    if (!(isAdmin ? RESCHEDULABLE : PATIENT_CANCELLABLE).includes(o.status)) throw new ApiError(409, "This order cannot be rescheduled in its current status");
    const [slot] = await tx.select().from(slots).where(and(eq(slots.id, slotId), eq(slots.active, true)));
    if (!slot) throw new ApiError(422, "Selected time slot is unavailable");
    assertBookableTime(date, slot.startTime);
    if (!isAdmin) {
      const cur = await slotForOrder(o);
      if ((labEpochMinutes(o.collectionDate, cur.startTime) - labNowEpochMinutes()) / 60 < config.cancellationCutoffHours) {
        throw new ApiError(409, "It is too close to the collection time to reschedule online. Please contact support.");
      }
    }
    const booked = await lockAndCountSlot(tx, date, slotId, o.id);
    if (booked >= slot.capacity) throw new ApiError(409, "This time slot is fully booked");
    const newStatus: OrderStatus = o.status === "collection_failed" ? "collection_scheduled" : o.status;
    await tx.update(orders).set({ collectionDate: date, slotId, status: newStatus }).where(eq(orders.id, id));
    await tx.insert(orderStatusHistory).values({
      orderId: id, fromStatus: o.status, toStatus: newStatus, changedBy: actor.id,
      remarks: `Rescheduled to ${date} ${slot.startTime}–${slot.endTime}${remarks ? ` – ${remarks}` : ""}`,
    });
    return { o, slot };
  });
  await audit(actor, "order.reschedule", "order", id, { date, slotId }, ip);
  if (isAdmin) await notify(result.o.userId, { type: "order", title: "Booking rescheduled", message: `${result.o.reference} was rescheduled to ${date} (${result.slot.startTime}–${result.slot.endTime}).`, link: `/dashboard/orders/${id}` });
  else await notifyAdmins({ type: "order", title: "Booking rescheduled by patient", message: `${result.o.reference} moved to ${date}.`, link: `/admin/orders/${id}` });
}

export async function assignStaff(admin: SessionUser, orderId: string, staffId: string, ip: string) {
  const [staff] = await db.select().from(users).where(and(eq(users.id, staffId), eq(users.role, "staff"), eq(users.status, "active"), isNull(users.deletedAt)));
  if (!staff) throw new ApiError(422, "Selected staff member is not available");
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!o) throw notFound("Order");
  if (o.method !== "home") throw new ApiError(422, "Staff can only be assigned to home collection orders");
  if (!["confirmed", "staff_assigned", "collection_scheduled", "collection_failed"].includes(o.status)) {
    throw new ApiError(409, "Confirm the booking before assigning staff");
  }
  await db.update(orders).set({ staffId }).where(eq(orders.id, orderId));
  if (o.status === "staff_assigned" || o.status === "collection_scheduled") {
    await db.insert(orderStatusHistory).values({ orderId, fromStatus: o.status, toStatus: o.status, changedBy: admin.id, remarks: `Reassigned to ${staff.name}` });
    await audit(admin, "order.reassign_staff", "order", orderId, { staffId }, ip);
  } else {
    await changeStatus(admin, orderId, "staff_assigned", { remarks: `Assigned to ${staff.name}`, ip });
  }
  await notify(staffId, { type: "assignment", title: "New collection assigned", message: `You were assigned ${o.reference} on ${o.collectionDate}.`, link: `/staff/${orderId}` });
}

// --------------------------------------------------------------- staff actions
export const STAFF_ACTIONS = ["accept", "on_the_way", "arrived", "collected", "failed", "note"] as const;
export type StaffAction = (typeof STAFF_ACTIONS)[number];

export async function staffAction(staff: SessionUser, orderId: string, action: StaffAction, remarks: string | undefined, ip: string) {
  const [o] = await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.staffId, staff.id)));
  if (!o) throw notFound("Booking"); // not assigned to this staff member
  const r = remarks?.trim() || undefined;
  switch (action) {
    case "accept":
      return changeStatus(staff, orderId, "collection_scheduled", { remarks: r ?? "Staff accepted the assignment", visible: false, ip, skipNotify: true });
    case "on_the_way":
      return changeStatus(staff, orderId, "staff_on_the_way", { remarks: r, ip });
    case "collected":
      if (!["staff_on_the_way"].includes(o.status)) throw new ApiError(409, "Mark yourself on the way before collecting the sample");
      return changeStatus(staff, orderId, "sample_collected", { remarks: r, ip });
    case "failed":
      return changeStatus(staff, orderId, "collection_failed", { remarks: r, ip });
    case "arrived":
      if (o.status !== "staff_on_the_way") throw new ApiError(409, "Mark yourself on the way first");
      await db.insert(orderStatusHistory).values({ orderId, fromStatus: o.status, toStatus: o.status, changedBy: staff.id, remarks: r ?? "Staff arrived at location" });
      await audit(staff, "order.staff_arrived", "order", orderId, {}, ip);
      await notify(o.userId, { type: "order", title: "Collection professional arrived", message: `Our professional has arrived for ${o.reference}.`, link: `/dashboard/orders/${orderId}` });
      return o;
    case "note":
      if (!r) throw new ApiError(422, "Enter a note");
      if (["cancelled", "completed"].includes(o.status)) throw new ApiError(409, "Order is closed");
      await db.insert(orderStatusHistory).values({ orderId, fromStatus: o.status, toStatus: o.status, changedBy: staff.id, remarks: `Note: ${r}`, visibleToPatient: false });
      return o;
  }
}

// --------------------------------------------------------------- queries
const orderCols = {
  id: orders.id, reference: orders.reference, status: orders.status, method: orders.method, collectionDate: orders.collectionDate,
  total: orders.total, paymentMethod: orders.paymentMethod, paymentStatus: orders.paymentStatus, createdAt: orders.createdAt,
  slotStart: slots.startTime, slotEnd: slots.endTime, reportReady: sql<boolean>`${orders.reportKey} is not null`,
};

export async function listPatientOrders(userId: string, f: { q?: string; status?: string }, page: number, limit: number, offset: number) {
  const conds: SQL[] = [eq(orders.userId, userId)];
  if (f.status) conds.push(eq(orders.status, f.status as OrderStatus));
  if (f.q) conds.push(ilike(orders.reference, `%${escapeLike(f.q)}%`));
  const where = and(...conds);
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(orders).where(where);
  const rows = await db.select(orderCols).from(orders).innerJoin(slots, eq(slots.id, orders.slotId)).where(where).orderBy(desc(orders.createdAt)).limit(limit).offset(offset);
  return { rows, meta: pageMeta(page, limit, total) };
}

export async function listAdminOrders(f: { q?: string; status?: string; from?: string; to?: string; staffId?: string; paymentStatus?: string; method?: string }, page: number, limit: number, offset: number) {
  const conds: SQL[] = [];
  if (f.status) conds.push(eq(orders.status, f.status as OrderStatus));
  if (f.paymentStatus) conds.push(eq(orders.paymentStatus, f.paymentStatus as PaymentStatus));
  if (f.method) conds.push(eq(orders.method, f.method as "home" | "lab"));
  if (f.staffId) conds.push(eq(orders.staffId, f.staffId));
  if (f.from) conds.push(gte(orders.collectionDate, f.from));
  if (f.to) conds.push(lte(orders.collectionDate, f.to));
  if (f.q) {
    const like = `%${escapeLike(f.q)}%`;
    conds.push(or(ilike(orders.reference, like), ilike(users.name, like), ilike(users.email, like))!);
  }
  const where = conds.length ? and(...conds) : undefined;
  const base = db.select({ n: sql<number>`count(*)::int` }).from(orders).innerJoin(users, eq(users.id, orders.userId));
  const [{ n }] = await (where ? base.where(where) : base);
  const q = db
    .select({ ...orderCols, patientName: users.name, staffId: orders.staffId })
    .from(orders)
    .innerJoin(slots, eq(slots.id, orders.slotId))
    .innerJoin(users, eq(users.id, orders.userId));
  const rows = await (where ? q.where(where) : q).orderBy(desc(orders.createdAt)).limit(limit).offset(offset);
  return { rows, meta: pageMeta(page, limit, n) };
}

async function loadOrderParts(orderId: string, patientVisibleOnly: boolean) {
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const hist = await db
    .select({ id: orderStatusHistory.id, fromStatus: orderStatusHistory.fromStatus, toStatus: orderStatusHistory.toStatus, remarks: orderStatusHistory.remarks, createdAt: orderStatusHistory.createdAt, byName: users.name, byRole: users.role, visibleToPatient: orderStatusHistory.visibleToPatient })
    .from(orderStatusHistory)
    .leftJoin(users, eq(users.id, orderStatusHistory.changedBy))
    .where(patientVisibleOnly ? and(eq(orderStatusHistory.orderId, orderId), eq(orderStatusHistory.visibleToPatient, true)) : eq(orderStatusHistory.orderId, orderId))
    .orderBy(orderStatusHistory.createdAt);
  const pays = await db.select().from(payments).where(eq(payments.orderId, orderId)).orderBy(desc(payments.createdAt));
  return { items, history: hist.map((h) => (patientVisibleOnly ? { ...h, byName: h.byRole === "patient" ? "You" : "Laboratory team", byRole: undefined } : h)), payments: pays.map(({ providerOrderId: _a, providerPaymentId: _b, ...p }) => (void _a, void _b, p)) };
}

export async function patientOrderDetail(userId: string, id: string) {
  const [o] = await db.select().from(orders).where(and(eq(orders.id, id), eq(orders.userId, userId)));
  if (!o) throw notFound("Order");
  const slot = await slotForOrder(o);
  const parts = await loadOrderParts(id, true);
  let staffName: string | null = null;
  if (o.staffId && ["staff_assigned", "collection_scheduled", "staff_on_the_way"].includes(o.status)) {
    const [s] = await db.select({ name: users.name }).from(users).where(eq(users.id, o.staffId));
    staffName = s?.name ?? null;
  }
  const { adminNotes: _a, staffId: _s, reportKey: _k, ...safe } = o;
  void _a; void _s; void _k;
  const cutoffOk = (labEpochMinutes(o.collectionDate, slot.startTime) - labNowEpochMinutes()) / 60 >= config.cancellationCutoffHours;
  return {
    order: { ...safe, reportReady: Boolean(o.reportKey) && ["report_ready", "completed"].includes(o.status) },
    slot: { startTime: slot.startTime, endTime: slot.endTime },
    staffName,
    canCancel: PATIENT_CANCELLABLE.includes(o.status) && cutoffOk,
    canReschedule: PATIENT_CANCELLABLE.includes(o.status) && cutoffOk,
    ...parts,
  };
}

export async function adminOrderDetail(id: string) {
  const [o] = await db.select().from(orders).where(eq(orders.id, id));
  if (!o) throw notFound("Order");
  const slot = await slotForOrder(o);
  const [patient] = await db.select({ id: users.id, name: users.name, email: users.email, phone: users.phone }).from(users).where(eq(users.id, o.userId));
  const [staff] = o.staffId ? await db.select({ id: users.id, name: users.name, phone: users.phone }).from(users).where(eq(users.id, o.staffId)) : [];
  const { reportKey: _k, ...safe } = o;
  void _k;
  return { order: { ...safe, reportReady: Boolean(o.reportKey) }, slot, patient, staff: staff ?? null, allowedNext: ORDER_TRANSITIONS[o.status], ...(await loadOrderParts(id, false)) };
}

export async function staffBookings(staffId: string, scope: "active" | "history", page: number, limit: number, offset: number) {
  const closed: OrderStatus[] = ["completed", "cancelled", "sample_collected", "processing", "report_ready", "collection_failed"];
  const where = and(eq(orders.staffId, staffId), scope === "active" ? sql`${orders.status} not in ('completed','cancelled','sample_collected','processing','report_ready','collection_failed')` : inArray(orders.status, closed));
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(orders).where(where);
  const rows = await db
    .select({ id: orders.id, reference: orders.reference, status: orders.status, collectionDate: orders.collectionDate, slotStart: slots.startTime, slotEnd: slots.endTime, pincode: sql<string>`${orders.addressSnapshot}->>'pincode'`, area: sql<string>`${orders.addressSnapshot}->>'area'` })
    .from(orders)
    .innerJoin(slots, eq(slots.id, orders.slotId))
    .where(where)
    .orderBy(scope === "active" ? orders.collectionDate : desc(orders.collectionDate), slots.startTime)
    .limit(limit)
    .offset(offset);
  return { rows, meta: pageMeta(page, limit, n) };
}

export async function staffBookingDetail(staffId: string, id: string) {
  const [o] = await db.select().from(orders).where(and(eq(orders.id, id), eq(orders.staffId, staffId)));
  if (!o) throw notFound("Booking");
  const slot = await slotForOrder(o);
  const [patient] = await db.select({ name: users.name }).from(users).where(eq(users.id, o.userId));
  const items = await db.select({ name: orderItems.name, code: orderItems.code, quantity: orderItems.quantity, preparation: orderItems.preparation }).from(orderItems).where(eq(orderItems.orderId, id));
  const history = await db
    .select({ id: orderStatusHistory.id, toStatus: orderStatusHistory.toStatus, remarks: orderStatusHistory.remarks, createdAt: orderStatusHistory.createdAt })
    .from(orderStatusHistory)
    .where(eq(orderStatusHistory.orderId, id))
    .orderBy(orderStatusHistory.createdAt);
  return {
    booking: {
      id: o.id, reference: o.reference, status: o.status, collectionDate: o.collectionDate, contactPhone: o.contactPhone, address: o.addressSnapshot,
      instructions: o.instructions, patientName: patient.name, paymentMethod: o.paymentMethod,
      amountToCollect: o.paymentMethod === "cash_on_collection" && o.paymentStatus !== "paid" ? o.total : 0,
    },
    slot: { startTime: slot.startTime, endTime: slot.endTime },
    items,
    history,
    allowedActions: allowedStaffActions(o.status),
  };
}

function allowedStaffActions(s: OrderStatus): StaffAction[] {
  switch (s) {
    case "staff_assigned": return ["accept", "on_the_way", "failed", "note"];
    case "collection_scheduled": return ["on_the_way", "failed", "note"];
    case "staff_on_the_way": return ["arrived", "collected", "failed", "note"];
    default: return s === "cancelled" || s === "completed" ? [] : ["note"];
  }
}
