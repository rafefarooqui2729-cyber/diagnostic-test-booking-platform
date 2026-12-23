import { z } from "zod";
import { parseBody, route } from "@/server/http";
import { rejectQuote } from "@/server/services/quotes";
import { text, uuidSchema } from "@/server/validators";

export const POST = route<{ id: string }>({ roles: ["patient"] }, async ({ req, user, params, ip }) => {
  const b = await parseBody(req, z.object({ reason: text(500).optional() }));
  await rejectQuote(user, uuidSchema.parse(params.id), b.reason, ip);
  return { message: "Quotation declined" };
});
