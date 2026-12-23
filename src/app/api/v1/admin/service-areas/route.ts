import { asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { serviceAreas } from "@/db/schema";
import { adminRoute, json, parseBody } from "@/server/http";
import { audit } from "@/server/notify";
import { pincodeSchema, text } from "@/server/validators";

export const areaSchema = z.object({ pincode: pincodeSchema, area: text(100).min(2), city: text(80).min(2), active: z.boolean().default(true) });
export const GET = adminRoute(async () => ({ data: await db.select().from(serviceAreas).orderBy(asc(serviceAreas.city), asc(serviceAreas.pincode)) }));
export const POST = adminRoute(async ({ req, user, ip }) => {
  const b = await parseBody(req, areaSchema);
  const [a] = await db.insert(serviceAreas).values(b).returning();
  await audit(user, "area.create", "service_area", a.id, { pincode: a.pincode }, ip);
  return json({ status: 201, message: "Service area added", data: a });
});
