import { z } from "zod";
import { parseBody, publicRoute } from "@/server/http";
import { requestPasswordReset } from "@/server/services/auth";
import { emailSchema } from "@/server/validators";

export const POST = publicRoute({ limit: { name: "RESET" } }, async ({ req }) => {
  const { email } = await parseBody(req, z.object({ email: emailSchema }));
  const link = await requestPasswordReset(email);
  // Always the same response so accounts cannot be enumerated. The link is only echoed under NODE_ENV=test.
  return { message: "If an account exists for that email, a reset link has been sent.", data: process.env.NODE_ENV === "test" ? { devLink: link } : null };
});
