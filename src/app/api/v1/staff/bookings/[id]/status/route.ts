import { z } from "zod";
import { parseBody, route } from "@/server/http";
import { STAFF_ACTIONS, staffAction, staffBookingDetail } from "@/server/services/orders";
import { text, uuidSchema } from "@/server/validators";

export const POST = route<{ id: string }>({ roles: ["staff"] }, async ({ req, user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const b = await parseBody(req, z.object({ action: z.enum(STAFF_ACTIONS), remarks: text(500).optional() }));
  await staffAction(user, id, b.action, b.remarks, ip);
  return { message: "Booking updated", data: await staffBookingDetail(user.id, id) };
});
