import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories } from "@/db/schema";
import { adminRoute, ApiError, notFound, parseBody } from "@/server/http";
import { audit } from "@/server/notify";
import { slugify, text, uuidSchema } from "@/server/validators";

const schema = z.object({ name: text(80).min(2), description: text(500).optional().or(z.literal("")), sortOrder: z.coerce.number().int().min(0).max(999), active: z.boolean() }).partial();

export const PATCH = adminRoute<{ id: string }>(async ({ req, user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const b = await parseBody(req, schema);
  const [c] = await db.update(categories).set({ ...b, ...(b.name && { slug: slugify(b.name) }) }).where(eq(categories.id, id)).returning();
  if (!c) throw notFound("Category");
  await audit(user, "catalog.category_update", "category", id, {}, ip);
  return { message: "Category updated", data: c };
});

export const DELETE = adminRoute<{ id: string }>(async ({ user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const r = await db.execute<{ c: number }>(sql`select count(*)::int c from tests where category_id = ${id} and deleted_at is null`);
  if ((r.rows[0]?.c ?? 0) > 0) throw new ApiError(409, "This category still contains tests. Move or remove them first, or disable the category instead.");
  const [c] = await db.delete(categories).where(eq(categories.id, id)).returning();
  if (!c) throw notFound("Category");
  await audit(user, "catalog.category_delete", "category", id, { name: c.name }, ip);
  return { message: "Category deleted" };
});
