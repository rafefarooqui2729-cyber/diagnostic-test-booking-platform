import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { serviceAreas } from "@/db/schema";
import { publicRoute } from "@/server/http";

export const GET = publicRoute({}, async ({ url }) => {
  const pin = url.searchParams.get("pincode");
  const rows = await db.select({ pincode: serviceAreas.pincode, area: serviceAreas.area, city: serviceAreas.city }).from(serviceAreas).where(and(eq(serviceAreas.active, true), pin ? eq(serviceAreas.pincode, pin) : undefined)).orderBy(asc(serviceAreas.city), asc(serviceAreas.pincode));
  return { data: rows, meta: pin ? { serviceable: rows.length > 0 } : undefined };
});
