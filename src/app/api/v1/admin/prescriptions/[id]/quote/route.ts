import { adminRoute, json, parseBody } from "@/server/http";
import { quoteInputSchema, saveQuote } from "@/server/services/quotes";
import { uuidSchema } from "@/server/validators";

export const POST = adminRoute<{ id: string }>(async ({ req, user, params, ip }) => {
  const b = await parseBody(req, quoteInputSchema);
  const q = await saveQuote(user, uuidSchema.parse(params.id), b, ip);
  return json({ status: 201, message: b.send ? "Quotation sent to patient" : "Draft saved", data: { id: q.id, reference: q.reference, total: q.total, status: q.status } });
});
