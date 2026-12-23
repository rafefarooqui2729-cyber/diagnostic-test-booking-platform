import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { prescriptions, quoteItems, quotes } from "@/db/schema";
import { notFound, route } from "@/server/http";
import { uuidSchema } from "@/server/validators";

/** Patient-visible quotation (never exposes internal notes). */
export const GET = route<{ id: string }>({ roles: ["patient"] }, async ({ user, params }) => {
  const id = uuidSchema.parse(params.id);
  const [row] = await db
    .select({ q: quotes, rxRef: prescriptions.reference, rxStatus: prescriptions.status })
    .from(quotes)
    .innerJoin(prescriptions, eq(prescriptions.id, quotes.prescriptionId))
    .where(and(eq(quotes.id, id), eq(prescriptions.userId, user.id)));
  if (!row || row.q.status === "draft") throw notFound("Quotation");
  const { internalNotes: _n, createdBy: _c, ...q } = row.q;
  void _n; void _c;
  return { data: { quote: q, items: await db.select().from(quoteItems).where(eq(quoteItems.quoteId, id)), prescriptionReference: row.rxRef, prescriptionStatus: row.rxStatus } };
});
