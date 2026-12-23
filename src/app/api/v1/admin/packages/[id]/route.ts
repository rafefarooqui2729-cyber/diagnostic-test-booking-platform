import { eq } from "drizzle-orm";
import { db } from "@/db";
import { packages, packageTests } from "@/db/schema";
import { adminRoute, notFound, parseBody } from "@/server/http";
import { audit } from "@/server/notify";
import { slugify, uuidSchema } from "@/server/validators";
import { packageSchema } from "../route";

export const PATCH = adminRoute<{ id: string }>(async ({ req, user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const b = await parseBody(req, packageSchema.partial());
  const p = await db.transaction(async (tx) => {
    const { testIds, ...rest } = b;
    const [row] = await tx.update(packages).set({ ...rest, ...(rest.description !== undefined && { description: rest.description || null }), ...(rest.name && { slug: slugify(rest.name) }) }).where(eq(packages.id, id)).returning();
    if (!row) throw notFound("Package");
    if (testIds) {
      await tx.delete(packageTests).where(eq(packageTests.packageId, id));
      await tx.insert(packageTests).values(testIds.map((testId) => ({ packageId: id, testId })));
    }
    return row;
  });
  await audit(user, "catalog.package_update", "package", id, { price: p.price }, ip);
  return { message: "Package updated", data: p };
});

export const DELETE = adminRoute<{ id: string }>(async ({ user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const [p] = await db.update(packages).set({ deletedAt: new Date(), active: false }).where(eq(packages.id, id)).returning();
  if (!p) throw notFound("Package");
  await audit(user, "catalog.package_delete", "package", id, {}, ip);
  return { message: "Package removed" };
});
