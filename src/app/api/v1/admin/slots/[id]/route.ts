import { eq } from "drizzle-orm";
import { db } from "@/db";
import { slots } from "@/db/schema";
import { adminRoute, ApiError, notFound, parseBody } from "@/server/http";
import { audit } from "@/server/notify";
import { uuidSchema } from "@/server/validators";
import { slotSchema } from "../route";

export const PATCH = adminRoute<{ id: string }>(async ({ req, user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const b = await parseBody(req, slotSchema);
  const [s] = await db.update(slots).set(b).where(eq(slots.id, id)).returning();
  if (!s) throw notFound("Slot");
  await audit(user, "slot.update", "slot", id, b, ip);
  return { message: "Slot updated", data: s };
});

/** Slots referenced by orders are deactivated rather than deleted. */
export const DELETE = adminRoute<{ id: string }>(async ({ user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  try {
    const [s] = await db.delete(slots).where(eq(slots.id, id)).returning();
    if (!s) throw notFound("Slot");
  } catch (e) {
    if (e instanceof ApiError) throw e;
    await db.update(slots).set({ active: false }).where(eq(slots.id, id));
    await audit(user, "slot.deactivate", "slot", id, {}, ip);
    return { message: "Slot has bookings, so it was disabled instead of deleted" };
  }
  await audit(user, "slot.delete", "slot", id, {}, ip);
  return { message: "Slot deleted" };
});
