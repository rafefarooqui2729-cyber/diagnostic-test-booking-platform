import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { prescriptions, quoteItems, quotes, tests } from "@/db/schema";
import type { SessionUser } from "../auth";
import { ApiError, notFound } from "../http";
import { audit, notify, notifyAdmins } from "../notify";
import { makeRef } from "../util";
import { text, uuidSchema } from "../validators";

export const quoteInputSchema = z.object({
  items: z
    .array(
      z.object({
        testId: uuidSchema.nullable().optional(),
        name: text(150).min(2, "Test name is required"),
        code: text(30).optional().or(z.literal("")),
        quantity: z.coerce.number().int().min(1).max(20),
        unitPrice: z.coerce.number().int().min(0).max(1_000_000),
        notes: text(500).optional().or(z.literal("")),
        preparation: text(1000).optional().or(z.literal("")),
      }),
    )
    .min(1, "Add at least one test"),
  collectionCharge: z.coerce.number().int().min(0).max(10000).default(0),
  discount: z.coerce.number().int().min(0).default(0),
  labComments: text(1500).optional().or(z.literal("")),
  internalNotes: text(1500).optional().or(z.literal("")),
  send: z.boolean().default(true),
});
export type QuoteInput = z.infer<typeof quoteInputSchema>;

export async function saveQuote(admin: SessionUser, prescriptionId: string, input: QuoteInput, ip: string) {
  const [rx] = await db.select().from(prescriptions).where(and(eq(prescriptions.id, prescriptionId), isNull(prescriptions.deletedAt)));
  if (!rx) throw notFound("Prescription");
  if (!["submitted", "under_review", "quote_ready", "requires_clarification"].includes(rx.status)) {
    throw new ApiError(409, `Cannot create a quotation for a prescription in status "${rx.status}"`);
  }
  // Catalog-mapped items must reference real, active tests.
  const ids = input.items.map((i) => i.testId).filter((x): x is string => !!x);
  if (ids.length) {
    const found = await db.select({ id: tests.id, active: tests.active, available: tests.available, name: tests.name }).from(tests).where(and(inArray(tests.id, ids), isNull(tests.deletedAt)));
    for (const id of ids) {
      const t = found.find((f) => f.id === id);
      if (!t) throw new ApiError(422, "A selected catalog test does not exist");
      if (!t.active || !t.available) throw new ApiError(422, `Test "${t.name}" is currently disabled`);
    }
  }
  const subtotal = input.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  if (input.discount > subtotal + input.collectionCharge) throw new ApiError(422, "Discount cannot exceed the quotation amount", [{ field: "discount", message: "Too high" }]);
  const total = subtotal + input.collectionCharge - input.discount;

  const quote = await db.transaction(async (tx) => {
    const [latest] = await tx.select({ version: quotes.version }).from(quotes).where(eq(quotes.prescriptionId, prescriptionId)).orderBy(desc(quotes.version)).limit(1);
    await tx.update(quotes).set({ status: "superseded" }).where(and(eq(quotes.prescriptionId, prescriptionId), inArray(quotes.status, ["draft", "sent"])));
    const [q] = await tx
      .insert(quotes)
      .values({
        reference: makeRef("QT"),
        prescriptionId,
        version: (latest?.version ?? 0) + 1,
        status: input.send ? "sent" : "draft",
        subtotal,
        collectionCharge: input.collectionCharge,
        discount: input.discount,
        total,
        labComments: input.labComments || null,
        internalNotes: input.internalNotes || null,
        createdBy: admin.id,
        sentAt: input.send ? new Date() : null,
      })
      .returning();
    await tx.insert(quoteItems).values(
      input.items.map((i) => ({
        quoteId: q.id,
        testId: i.testId ?? null,
        name: i.name,
        code: i.code || null,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        notes: i.notes || null,
        preparation: i.preparation || null,
      })),
    );
    await tx
      .update(prescriptions)
      .set({ status: input.send ? "quote_ready" : "under_review", reviewerId: admin.id, reviewedAt: new Date() })
      .where(eq(prescriptions.id, prescriptionId));
    return q;
  });
  await audit(admin, input.send ? "quote.send" : "quote.save_draft", "quote", quote.id, { reference: quote.reference, total, prescription: rx.reference }, ip);
  if (input.send) {
    await notify(rx.userId, { type: "quote", title: "Your quotation is ready", message: `Quotation ${quote.reference} (₹${total}) is ready for your review.`, link: `/dashboard/prescriptions/${prescriptionId}` });
  }
  return quote;
}

async function ownedSentQuote(user: SessionUser, quoteId: string) {
  const [row] = await db
    .select({ q: quotes, rx: prescriptions })
    .from(quotes)
    .innerJoin(prescriptions, eq(prescriptions.id, quotes.prescriptionId))
    .where(and(eq(quotes.id, quoteId), eq(prescriptions.userId, user.id)));
  if (!row) throw notFound("Quotation");
  if (row.q.status !== "sent" || row.rx.status !== "quote_ready") throw new ApiError(409, "This quotation is no longer awaiting your response");
  return row;
}

export async function acceptQuote(user: SessionUser, quoteId: string, ip: string) {
  const { q, rx } = await ownedSentQuote(user, quoteId);
  await db.transaction(async (tx) => {
    await tx.update(quotes).set({ status: "accepted", respondedAt: new Date() }).where(eq(quotes.id, q.id));
    await tx.update(prescriptions).set({ status: "patient_accepted" }).where(eq(prescriptions.id, rx.id));
  });
  await audit(user, "quote.accept", "quote", q.id, { reference: q.reference }, ip);
  await notifyAdmins({ type: "quote", title: "Quotation accepted", message: `Patient accepted ${q.reference} for ${rx.reference}.`, link: `/admin/prescriptions/${rx.id}` });
}

export async function rejectQuote(user: SessionUser, quoteId: string, reason: string | undefined, ip: string) {
  const { q, rx } = await ownedSentQuote(user, quoteId);
  await db.transaction(async (tx) => {
    await tx.update(quotes).set({ status: "rejected", respondedAt: new Date(), declineReason: reason || null }).where(eq(quotes.id, q.id));
    await tx.update(prescriptions).set({ status: "patient_declined" }).where(eq(prescriptions.id, rx.id));
  });
  await audit(user, "quote.reject", "quote", q.id, { reference: q.reference }, ip);
  await notifyAdmins({ type: "quote", title: "Quotation declined", message: `Patient declined ${q.reference} for ${rx.reference}.`, link: `/admin/prescriptions/${rx.id}` });
}
