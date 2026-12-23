import { z } from "zod";
import { parseBody, publicRoute } from "@/server/http";
import { verifyEmail } from "@/server/services/auth";

export const POST = publicRoute({ limit: { name: "RESET" } }, async ({ req }) => {
  const { token } = await parseBody(req, z.object({ token: z.string().min(20).max(200) }));
  await verifyEmail(token);
  return { message: "Email verified" };
});
