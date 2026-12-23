import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { addresses } from "@/db/schema";
import { json, parseBody, route } from "@/server/http";
import { addressSchema } from "@/server/validators";

export const GET = route({}, async ({ user }) => ({
  data: await db.select().from(addresses).where(and(eq(addresses.userId, user.id), isNull(addresses.deletedAt))).orderBy(desc(addresses.isDefault), desc(addresses.createdAt)),
}));

export const POST = route({ roles: ["patient"] }, async ({ req, user }) => {
  const b = await parseBody(req, addressSchema);
  const existing = await db.select({ id: addresses.id }).from(addresses).where(and(eq(addresses.userId, user.id), isNull(addresses.deletedAt)));
  const makeDefault = b.isDefault || existing.length === 0;
  const [a] = await db.transaction(async (tx) => {
    if (makeDefault) await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, user.id));
    return tx.insert(addresses).values({ ...b, line2: b.line2 || null, userId: user.id, isDefault: makeDefault }).returning();
  });
  return json({ status: 201, message: "Address saved", data: a });
});
