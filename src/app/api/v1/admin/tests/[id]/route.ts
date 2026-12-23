import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tests } from "@/db/schema";
import { adminRoute, notFound, parseBody } from "@/server/http";
import { audit } from "@/server/notify";
import { testInputSchema, uuidSchema } from "@/server/validators";

export const PATCH = adminRoute<{ id: string }>(async ({ req, user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const b = await parseBody(req, testInputSchema.partial());
  const [old] = await db.select().from(tests).where(eq(tests.id, id));
  if (!old) throw notFound("Test");
  const [t] = await db.update(tests).set({ ...b, ...(b.fastingRequired === false && { fastingHours: null }) }).where(eq(tests.id, id)).returning();
  await audit(user, b.price !== undefined && b.price !== old.price ? "catalog.price_change" : "catalog.test_update", "test", id, { code: t.code, oldPrice: old.price, newPrice: t.price }, ip);
  return { message: "Test updated", data: t };
});

/** Soft delete: past quotes/orders keep referencing the test. */
export const DELETE = adminRoute<{ id: string }>(async ({ user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const [t] = await db.update(tests).set({ deletedAt: new Date(), active: false }).where(eq(tests.id, id)).returning();
  if (!t) throw notFound("Test");
  await audit(user, "catalog.test_delete", "test", id, { code: t.code }, ip);
  return { message: "Test removed from the catalog" };
});
