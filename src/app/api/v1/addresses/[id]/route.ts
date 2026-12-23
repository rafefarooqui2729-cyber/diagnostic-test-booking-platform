import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { addresses } from "@/db/schema";
import { notFound, parseBody, route } from "@/server/http";
import { addressSchema, uuidSchema } from "@/server/validators";

export const PATCH = route<{ id: string }>({ roles: ["patient"] }, async ({ req, user, params }) => {
  const id = uuidSchema.parse(params.id);
  const b = await parseBody(req, addressSchema);
  const [a] = await db.transaction(async (tx) => {
    if (b.isDefault) await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, user.id));
    return tx.update(addresses).set({ ...b, line2: b.line2 || null }).where(and(eq(addresses.id, id), eq(addresses.userId, user.id), isNull(addresses.deletedAt))).returning();
  });
  if (!a) throw notFound("Address");
  return { message: "Address updated", data: a };
});

export const DELETE = route<{ id: string }>({ roles: ["patient"] }, async ({ user, params }) => {
  const id = uuidSchema.parse(params.id);
  const [a] = await db.update(addresses).set({ deletedAt: new Date(), isDefault: false }).where(and(eq(addresses.id, id), eq(addresses.userId, user.id), isNull(addresses.deletedAt))).returning({ id: addresses.id });
  if (!a) throw notFound("Address");
  return { message: "Address removed" };
});
