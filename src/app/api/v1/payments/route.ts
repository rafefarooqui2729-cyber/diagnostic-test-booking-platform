import { z } from "zod";
import { json, parseBody, route } from "@/server/http";
import { initiateOnlinePayment, patientPayments } from "@/server/services/payments";
import { uuidSchema } from "@/server/validators";

export const GET = route({ roles: ["patient"] }, async ({ user }) => ({ data: await patientPayments(user.id) }));

export const POST = route({ roles: ["patient"] }, async ({ req, user, ip }) => {
  const { orderId } = await parseBody(req, z.object({ orderId: uuidSchema }));
  return json({ status: 201, message: "Payment initiated", data: await initiateOnlinePayment(user, orderId, ip) });
});
