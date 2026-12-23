import { z } from "zod";
import { parseBody, route } from "@/server/http";
import { verifyOnlinePayment } from "@/server/services/payments";

const schema = z.object({ razorpay_order_id: z.string().min(5).max(100), razorpay_payment_id: z.string().min(5).max(100), razorpay_signature: z.string().min(10).max(200) });

export const POST = route({ roles: ["patient"] }, async ({ req, user, ip }) => {
  const p = await verifyOnlinePayment(user, await parseBody(req, schema), ip);
  return { message: "Payment verified", data: { id: p.id, status: p.status } };
});
