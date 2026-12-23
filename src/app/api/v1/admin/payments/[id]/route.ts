import { z } from "zod";
import { adminRoute, parseBody } from "@/server/http";
import { recordOfflinePayment, refundPayment } from "@/server/services/payments";
import { text, uuidSchema } from "@/server/validators";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mark_paid") }),
  z.object({ action: z.literal("mark_failed") }),
  z.object({ action: z.literal("refund"), amount: z.coerce.number().int().min(1), reason: text(300).min(3, "Reason required") }),
]);

export const POST = adminRoute<{ id: string }>(async ({ req, user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const b = await parseBody(req, schema);
  if (b.action === "refund") {
    const status = await refundPayment(user, id, b.amount, b.reason, ip);
    return { message: `Refund recorded (${status.replace(/_/g, " ")})` };
  }
  await recordOfflinePayment(user, id, b.action, ip);
  return { message: b.action === "mark_paid" ? "Payment recorded as paid" : "Payment marked as failed" };
});
