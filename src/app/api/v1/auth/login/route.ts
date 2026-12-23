import { z } from "zod";
import { createSession, sessionCookie } from "@/server/auth";
import { json, parseBody, publicRoute } from "@/server/http";
import { authenticate } from "@/server/services/auth";
import { emailSchema } from "@/server/validators";

const schema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });

export const POST = publicRoute({ limit: { name: "LOGIN" } }, async ({ req, ip }) => {
  const { email, password } = await parseBody(req, schema);
  const user = await authenticate(email, password, ip);
  const { token, expiresAt } = await createSession(user.id, user.role, req.headers.get("user-agent"));
  return json({ message: "Signed in", data: { id: user.id, name: user.name, email: user.email, role: user.role }, headers: { "Set-Cookie": sessionCookie(token, expiresAt) } });
});
