import { adminRoute, json, pageParams, parseBody } from "@/server/http";
import { db } from "@/db";
import { tests } from "@/db/schema";
import { audit } from "@/server/notify";
import { listTests } from "@/server/services/catalog";
import { testInputSchema } from "@/server/validators";

export const GET = adminRoute(async ({ url }) => {
  const { page, limit, offset } = pageParams(url, 15);
  const sp = url.searchParams;
  const { rows, meta } = await listTests({ q: sp.get("q")?.slice(0, 100) || undefined, category: sp.get("category") || undefined, sort: sp.get("sort") || undefined, includeInactive: true }, page, limit, offset);
  return { data: rows, meta };
});

export const POST = adminRoute(async ({ req, user, ip }) => {
  const b = await parseBody(req, testInputSchema);
  const [t] = await db.insert(tests).values({ ...b, description: b.description || null, preparation: b.preparation || null, fastingHours: b.fastingRequired ? (b.fastingHours ?? null) : null }).returning();
  await audit(user, "catalog.test_create", "test", t.id, { code: t.code, price: t.price }, ip);
  return json({ status: 201, message: "Test created", data: t });
});
