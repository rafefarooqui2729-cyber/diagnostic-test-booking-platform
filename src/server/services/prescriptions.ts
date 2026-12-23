import { and, desc, eq, ilike, inArray, isNull, or, sql, gte, lte, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { addresses, orders, prescriptions, quoteItems, quotes, tests, users } from "@/db/schema";
import type { PrescriptionStatus } from "@/lib/constants";
import type { SessionUser } from "../auth";
import { ApiError, notFound, pageMeta } from "../http";
import { audit, notify, notifyAdmins } from "../notify";
import { newStorageKey, storage, type ValidatedUpload } from "../storage";
import { escapeLike, makeRef } from "../util";

const OPEN_FOR_PATIENT_CANCEL: PrescriptionStatus[] = ["submitted", "under_review", "requires_clarification", "quote_ready"];

export async function createPrescription(
  user: SessionUser,
  input: { addressId?: string | null; notes?: string; requestedTestIds: { testId: string; quantity: number }[]; consent: boolean },
  file: ValidatedUpload,
  ip: string,
  opts: { demo?: boolean } = {},
) {
  if (!input.consent) throw new ApiError(422, "You must confirm the upload consent");
  if (input.addressId) {
    const [a] = await db.select({ id: addresses.id }).from(addresses).where(and(eq(addresses.id, input.addressId), eq(addresses.userId, user.id), isNull(addresses.deletedAt)));
    if (!a) throw new ApiError(422, "Selected address was not found", [{ field: "addressId", message: "Invalid address" }]);
  }
  let requested: { testId: string; name: string; code: string; quantity: number }[] = [];
  if (input.requestedTestIds.length) {
    const rows = await db.select().from(tests).where(and(inArray(tests.id, input.requestedTestIds.map((t) => t.testId)), isNull(tests.deletedAt)));
    requested = rows.map((t) => ({ testId: t.id, name: t.name, code: t.code, quantity: input.requestedTestIds.find((r) => r.testId === t.id)?.quantity ?? 1 }));
  }
  const [dup] = await db
    .select({ reference: prescriptions.reference })
    .from(prescriptions)
    .where(and(eq(prescriptions.userId, user.id), eq(prescriptions.fileSha256, file.sha256), inArray(prescriptions.status, ["submitted", "under_review", "requires_clarification", "quote_ready"])));
  if (dup) throw new ApiError(409, `This prescription was already submitted (${dup.reference})`);

  const key = newStorageKey("prescriptions");
  await storage.put(key, file.buffer);
  try {
    const [rx] = await db
      .insert(prescriptions)
      .values({
        reference: makeRef("RX"),
        userId: user.id,
        addressId: input.addressId || null,
        status: "submitted",
        notes: input.notes || null,
        requestedTests: requested,
        fileKey: key,
        fileName: file.name,
        fileMime: file.mime,
        fileSize: file.size,
        fileSha256: file.sha256,
        isDemoFile: opts.demo ?? false,
        consentAt: new Date(),
      })
      .returning();
    await audit(user, "prescription.upload", "prescription", rx.id, { reference: rx.reference }, ip);
    await notify(user.id, { type: "prescription", title: "Prescription received", message: `Your prescription ${rx.reference} was submitted and is waiting for review.`, link: `/dashboard/prescriptions/${rx.id}` });
    await notifyAdmins({ type: "prescription", title: "New prescription to review", message: `Prescription ${rx.reference} is pending review.`, link: `/admin/prescriptions/${rx.id}` });
    return rx;
  } catch (e) {
    await storage.remove(key);
    throw e;
  }
}

const publicRx = (rx: typeof prescriptions.$inferSelect) => {
  const { internalNotes: _i, fileKey: _k, fileSha256: _s, reviewerId: _r, deletedAt: _d, ...rest } = rx;
  void _i; void _k; void _s; void _r; void _d;
  return rest;
};

export async function listPatientPrescriptions(userId: string, page: number, limit: number, offset: number, status?: string, q?: string) {
  const conds: SQL[] = [eq(prescriptions.userId, userId), isNull(prescriptions.deletedAt)];
  if (status) conds.push(eq(prescriptions.status, status as PrescriptionStatus));
  if (q) conds.push(ilike(prescriptions.reference, `%${escapeLike(q)}%`));
  const where = and(...conds);
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(prescriptions).where(where);
  const rows = await db.select().from(prescriptions).where(where).orderBy(desc(prescriptions.createdAt)).limit(limit).offset(offset);
  return { rows: rows.map(publicRx), meta: pageMeta(page, limit, total) };
}

export async function getOwnedPrescription(userId: string, id: string) {
  const [rx] = await db.select().from(prescriptions).where(and(eq(prescriptions.id, id), eq(prescriptions.userId, userId), isNull(prescriptions.deletedAt)));
  if (!rx) throw notFound("Prescription");
  return rx;
}

export async function patientPrescriptionDetail(userId: string, id: string) {
  const rx = await getOwnedPrescription(userId, id);
  const qs = await db
    .select()
    .from(quotes)
    .where(and(eq(quotes.prescriptionId, id), inArray(quotes.status, ["sent", "accepted", "rejected"])))
    .orderBy(desc(quotes.version));
  const quote = qs[0] ?? null;
  const items = quote ? await db.select().from(quoteItems).where(eq(quoteItems.quoteId, quote.id)) : [];
  const [order] = quote ? await db.select({ id: orders.id, reference: orders.reference }).from(orders).where(eq(orders.quoteId, quote.id)) : [];
  const q = quote ? (({ internalNotes: _n, createdBy: _c, ...r }) => (void _n, void _c, r))(quote) : null;
  return { prescription: publicRx(rx), quote: q, quoteItems: items, order: order ?? null };
}

export async function patientCancelPrescription(user: SessionUser, id: string, ip: string) {
  const rx = await getOwnedPrescription(user.id, id);
  if (!OPEN_FOR_PATIENT_CANCEL.includes(rx.status)) throw new ApiError(409, "This prescription can no longer be cancelled");
  await db.transaction(async (tx) => {
    await tx.update(prescriptions).set({ status: "cancelled" }).where(eq(prescriptions.id, id));
    await tx.update(quotes).set({ status: "superseded" }).where(and(eq(quotes.prescriptionId, id), inArray(quotes.status, ["draft", "sent"])));
  });
  await audit(user, "prescription.cancel", "prescription", id, {}, ip);
}

export async function patientRespond(user: SessionUser, id: string, message: string, ip: string) {
  const rx = await getOwnedPrescription(user.id, id);
  if (rx.status !== "requires_clarification") throw new ApiError(409, "No clarification is currently requested");
  await db.update(prescriptions).set({ patientResponse: message, status: "submitted" }).where(eq(prescriptions.id, id));
  await audit(user, "prescription.clarification_response", "prescription", id, {}, ip);
  await notifyAdmins({ type: "prescription", title: "Clarification provided", message: `Patient responded on ${rx.reference}.`, link: `/admin/prescriptions/${id}` });
}

// ------------------------------------------------------------------ admin
export async function adminListPrescriptions(f: { status?: string; q?: string; from?: string; to?: string }, page: number, limit: number, offset: number) {
  const conds: SQL[] = [isNull(prescriptions.deletedAt)];
  if (f.status) conds.push(eq(prescriptions.status, f.status as PrescriptionStatus));
  if (f.q) {
    const like = `%${escapeLike(f.q)}%`;
    conds.push(or(ilike(prescriptions.reference, like), ilike(users.name, like), ilike(users.email, like))!);
  }
  if (f.from) conds.push(gte(prescriptions.createdAt, new Date(f.from)));
  if (f.to) conds.push(lte(prescriptions.createdAt, new Date(f.to + "T23:59:59")));
  const where = and(...conds);
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(prescriptions).innerJoin(users, eq(users.id, prescriptions.userId)).where(where);
  const rows = await db
    .select({
      id: prescriptions.id,
      reference: prescriptions.reference,
      status: prescriptions.status,
      createdAt: prescriptions.createdAt,
      patientName: users.name,
      patientEmail: users.email,
      isDemoFile: prescriptions.isDemoFile,
    })
    .from(prescriptions)
    .innerJoin(users, eq(users.id, prescriptions.userId))
    .where(where)
    .orderBy(sql`case when ${prescriptions.status} in ('submitted','under_review') then 0 else 1 end`, desc(prescriptions.createdAt))
    .limit(limit)
    .offset(offset);
  return { rows, meta: pageMeta(page, limit, total) };
}

export async function adminPrescriptionDetail(id: string) {
  const [row] = await db
    .select({ rx: prescriptions, patient: { id: users.id, name: users.name, email: users.email, phone: users.phone } })
    .from(prescriptions)
    .innerJoin(users, eq(users.id, prescriptions.userId))
    .where(and(eq(prescriptions.id, id), isNull(prescriptions.deletedAt)));
  if (!row) throw notFound("Prescription");
  const { fileKey: _k, fileSha256: _s, ...rx } = row.rx;
  void _k; void _s;
  const [address] = row.rx.addressId ? await db.select().from(addresses).where(eq(addresses.id, row.rx.addressId)) : [];
  const qs = await db.select().from(quotes).where(eq(quotes.prescriptionId, id)).orderBy(desc(quotes.version));
  const items = qs.length ? await db.select().from(quoteItems).where(inArray(quoteItems.quoteId, qs.map((q) => q.id))) : [];
  return { prescription: rx, patient: row.patient, address: address ?? null, quotes: qs.map((q) => ({ ...q, items: items.filter((i) => i.quoteId === q.id) })) };
}

type ReviewAction = "start_review" | "request_clarification" | "reject";
export async function reviewPrescription(admin: SessionUser, id: string, action: ReviewAction, note: string | undefined, internalNotes: string | undefined, ip: string) {
  const [rx] = await db.select().from(prescriptions).where(and(eq(prescriptions.id, id), isNull(prescriptions.deletedAt)));
  if (!rx) throw notFound("Prescription");
  const reviewable: PrescriptionStatus[] = ["submitted", "under_review", "requires_clarification", "quote_ready"];
  if (!reviewable.includes(rx.status)) throw new ApiError(409, `A prescription in status "${rx.status}" cannot be reviewed`);
  if (action !== "start_review" && !note?.trim()) throw new ApiError(422, "A reason / message is required", [{ field: "note", message: "Required" }]);

  const set: Partial<typeof prescriptions.$inferInsert> = { reviewerId: admin.id, reviewedAt: new Date() };
  if (internalNotes !== undefined) set.internalNotes = internalNotes;
  let title = "";
  let message = "";
  if (action === "start_review") {
    set.status = "under_review";
    title = "Prescription under review";
    message = `Your prescription ${rx.reference} is being reviewed by our team.`;
  } else if (action === "request_clarification") {
    set.status = "requires_clarification";
    set.clarificationNote = note;
    title = "We need more information";
    message = `Please review the clarification requested for ${rx.reference}.`;
  } else {
    set.status = "rejected";
    set.rejectionReason = note;
    title = "Prescription could not be processed";
    message = `Your prescription ${rx.reference} was not accepted. Reason: ${note}`;
  }
  await db.transaction(async (tx) => {
    await tx.update(prescriptions).set(set).where(eq(prescriptions.id, id));
    if (action !== "start_review") await tx.update(quotes).set({ status: "superseded" }).where(and(eq(quotes.prescriptionId, id), inArray(quotes.status, ["draft", "sent"])));
  });
  await audit(admin, `prescription.${action}`, "prescription", id, { reference: rx.reference }, ip);
  await notify(rx.userId, { type: "prescription", title, message, link: `/dashboard/prescriptions/${id}` });
}
