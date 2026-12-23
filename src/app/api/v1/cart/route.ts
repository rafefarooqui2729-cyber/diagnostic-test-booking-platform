import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cartItems, categories, tests } from "@/db/schema";
import { ApiError, json, parseBody, route } from "@/server/http";
import { uuidSchema } from "@/server/validators";

const list = (userId: string) =>
  db
    .select({ testId: tests.id, code: tests.code, name: tests.name, price: tests.price, quantity: cartItems.quantity, category: categories.name, fastingRequired: tests.fastingRequired })
    .from(cartItems)
    .innerJoin(tests, eq(tests.id, cartItems.testId))
    .innerJoin(categories, eq(categories.id, tests.categoryId))
    .where(eq(cartItems.userId, userId));

const item = z.object({ testId: uuidSchema, quantity: z.coerce.number().int().min(1).max(10).default(1) });

export const GET = route({ roles: ["patient"] }, async ({ user }) => ({ data: await list(user.id) }));

export const POST = route({ roles: ["patient"] }, async ({ req, user }) => {
  const b = await parseBody(req, item);
  const [t] = await db.select({ id: tests.id }).from(tests).where(and(eq(tests.id, b.testId), eq(tests.active, true), eq(tests.available, true), isNull(tests.deletedAt)));
  if (!t) throw new ApiError(422, "This test is not available");
  await db.insert(cartItems).values({ userId: user.id, testId: b.testId, quantity: b.quantity }).onConflictDoNothing();
  return json({ status: 201, message: "Added to your test list", data: await list(user.id) });
});

export const PATCH = route({ roles: ["patient"] }, async ({ req, user }) => {
  const b = await parseBody(req, item);
  await db.update(cartItems).set({ quantity: b.quantity }).where(and(eq(cartItems.userId, user.id), eq(cartItems.testId, b.testId)));
  return { data: await list(user.id) };
});

export const DELETE = route({ roles: ["patient"] }, async ({ user, url }) => {
  const testId = url.searchParams.get("testId");
  if (testId) await db.delete(cartItems).where(and(eq(cartItems.userId, user.id), eq(cartItems.testId, uuidSchema.parse(testId))));
  else await db.delete(cartItems).where(eq(cartItems.userId, user.id));
  return { message: "Updated", data: await list(user.id) };
});
