import { createSession, sessionCookie } from "@/server/auth";
import { json, parseBody, publicRoute } from "@/server/http";
import { registerPatient } from "@/server/services/auth";
import { registerSchema } from "@/server/validators";

export const POST = publicRoute({ limit: { name: "REGISTER" } }, async ({ req, ip }) => {
  const body = await parseBody(req, registerSchema);
  const user = await registerPatient(body, ip);
  const { token, expiresAt } = await createSession(user.id, user.role, req.headers.get("user-agent"));
  return json({ status: 201, message: "Account created successfully", data: { id: user.id, name: user.name, email: user.email, role: user.role }, headers: { "Set-Cookie": sessionCookie(token, expiresAt) } });
});
