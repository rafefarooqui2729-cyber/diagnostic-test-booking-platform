import { z } from "zod";
import { db } from "@/db";
import { slots } from "@/db/schema";
import { adminRoute, json, parseBody } from "@/server/http";
import { audit } from "@/server/notify";
import { asc } from "drizzle-orm";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
export const slotSchema = z.object({ startTime: hhmm, endTime: hhmm, capacity: z.coerce.number().int().min(1).max(200), active: z.boolean().default(true) }).refine((s) => s.endTime > s.startTime, { message: "End time must be after start time", path: ["endTime"] });

export const GET = adminRoute(async () => ({ data: await db.select().from(slots).orderBy(asc(slots.startTime)) }));
export const POST = adminRoute(async ({ req, user, ip }) => {
  const b = await parseBody(req, slotSchema);
  const [s] = await db.insert(slots).values(b).returning();
  await audit(user, "slot.create", "slot", s.id, b, ip);
  return json({ status: 201, message: "Slot created", data: s });
});
