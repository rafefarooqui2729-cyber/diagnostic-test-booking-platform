import { z } from "zod";
import { db } from "@/db";
import { packages, packageTests } from "@/db/schema";
import { adminRoute, json, parseBody } from "@/server/http";
import { audit } from "@/server/notify";
import { listPackages } from "@/server/services/catalog";
import { slugify, text, uuidSchema } from "@/server/validators";

export const packageSchema = z.object({ name: text(120).min(2), description: text(1000).optional().or(z.literal("")), price: z.coerce.number().int().min(0).max(1_000_000), active: z.boolean().default(true), testIds: z.array(uuidSchema).min(1, "Select at least one test").max(60) });

export const GET = adminRoute(async () => ({ data: await listPackages(true) }));
export const POST = adminRoute(async ({ req, user, ip }) => {
  const b = await parseBody(req, packageSchema);
  const p = await db.transaction(async (tx) => {
    const [row] = await tx.insert(packages).values({ name: b.name, slug: slugify(b.name), description: b.description || null, price: b.price, active: b.active }).returning();
    await tx.insert(packageTests).values(b.testIds.map((testId) => ({ packageId: row.id, testId })));
    return row;
  });
  await audit(user, "catalog.package_create", "package", p.id, { name: p.name, price: p.price }, ip);
  return json({ status: 201, message: "Package created", data: p });
});
