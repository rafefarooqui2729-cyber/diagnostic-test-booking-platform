import { z } from "zod";
import { parseBody, publicRoute } from "@/server/http";
import { resetPassword } from "@/server/services/auth";
import { passwordSchema } from "@/server/validators";

export const POST = publicRoute({ limit: { name: "RESET" } }, async ({ req }) => {
  const { token, password } = await parseBody(req, z.object({ token: z.string().min(20).max(200), password: passwordSchema }));
  await resetPassword(token, password);
  return { message: "Password updated. You can now sign in." };
});
