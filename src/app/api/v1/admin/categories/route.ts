import { z } from "zod";
import { db } from "@/db";
import { categories } from "@/db/schema";
import { adminRoute, json, parseBody } from "@/server/http";
import { audit } from "@/server/notify";
import { listCategories } from "@/server/services/catalog";
import { slugify, text } from "@/server/validators";

export const categorySchema = z.object({ name: text(80).min(2), description: text(500).optional().or(z.literal("")), sortOrder: z.coerce.number().int().min(0).max(999).default(0), active: z.boolean().default(true) });

export const GET = adminRoute(async () => ({ data: await listCategories(true) }));
export const POST = adminRoute(async ({ req, user, ip }) => {
  const b = await parseBody(req, categorySchema);
  const [c] = await db.insert(categories).values({ ...b, description: b.description || null, slug: slugify(b.name) }).returning();
  await audit(user, "catalog.category_create", "category", c.id, { name: c.name }, ip);
  return json({ status: 201, message: "Category created", data: c });
});
