import { z } from "zod";
import { parseBody, route } from "@/server/http";
import { rescheduleOrder } from "@/server/services/orders";
import { dateSchema, uuidSchema } from "@/server/validators";

export const POST = route<{ id: string }>({ roles: ["patient"] }, async ({ req, user, params, ip }) => {
  const b = await parseBody(req, z.object({ date: dateSchema, slotId: uuidSchema }));
  await rescheduleOrder(user, uuidSchema.parse(params.id), b.date, b.slotId, undefined, ip);
  return { message: "Booking rescheduled" };
});
