import { eq } from "drizzle-orm";
import { db } from "@/db";
import { serviceAreas } from "@/db/schema";
import { adminRoute, notFound, parseBody } from "@/server/http";
import { audit } from "@/server/notify";
import { uuidSchema } from "@/server/validators";
import { areaSchema } from "../route";

export const PATCH = adminRoute<{ id: string }>(async ({ req, user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const b = await parseBody(req, areaSchema);
  const [a] = await db.update(serviceAreas).set(b).where(eq(serviceAreas.id, id)).returning();
  if (!a) throw notFound("Service area");
  await audit(user, "area.update", "service_area", id, { active: a.active }, ip);
  return { message: "Service area updated", data: a };
});
export const DELETE = adminRoute<{ id: string }>(async ({ user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const [a] = await db.delete(serviceAreas).where(eq(serviceAreas.id, id)).returning();
  if (!a) throw notFound("Service area");
  await audit(user, "area.delete", "service_area", id, { pincode: a.pincode }, ip);
  return { message: "Service area removed" };
});
