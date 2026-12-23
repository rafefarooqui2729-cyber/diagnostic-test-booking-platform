import { z } from "zod";
import { parseBody, route } from "@/server/http";
import { cancelOrderByPatient } from "@/server/services/orders";
import { text, uuidSchema } from "@/server/validators";

export const POST = route<{ id: string }>({ roles: ["patient"] }, async ({ req, user, params, ip }) => {
  const { reason } = await parseBody(req, z.object({ reason: text(500).min(3, "Please share a reason") }));
  await cancelOrderByPatient(user, uuidSchema.parse(params.id), reason, ip);
  return { message: "Booking cancelled" };
});
