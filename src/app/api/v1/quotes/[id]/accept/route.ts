import { route } from "@/server/http";
import { acceptQuote } from "@/server/services/quotes";
import { uuidSchema } from "@/server/validators";

export const POST = route<{ id: string }>({ roles: ["patient"] }, async ({ user, params, ip }) => {
  await acceptQuote(user, uuidSchema.parse(params.id), ip);
  return { message: "Quotation accepted. You can now book your collection." };
});
