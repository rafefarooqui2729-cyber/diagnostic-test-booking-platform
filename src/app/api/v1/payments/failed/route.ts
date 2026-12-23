import { z } from "zod";
import { parseBody, route } from "@/server/http";
import { reportClientFailure } from "@/server/services/payments";

export const POST = route({ roles: ["patient"] }, async ({ req, user }) => {
  const b = await parseBody(req, z.object({ razorpay_order_id: z.string().min(5).max(100), reason: z.string().max(300).optional() }));
  await reportClientFailure(user, b.razorpay_order_id, b.reason ?? "Payment failed");
  return { message: "Payment failure recorded" };
});
