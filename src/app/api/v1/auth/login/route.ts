import { z } from "zod";
import { createSession, sessionCookie } from "@/server/auth";
import { ApiError, json, parseBody, publicRoute } from "@/server/http";
import { audit } from "@/server/notify";
import { authenticate } from "@/server/services/auth";
import { emailSchema } from "@/server/validators";

const schema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
  portal: z.enum(["patient", "staff_admin"]).optional(),
});

const STAFF_ADMIN_ROLES = new Set(["admin", "super_admin", "staff"]);

export const POST = publicRoute({ limit: { name: "LOGIN" } }, async ({ req, ip }) => {
  const { email, password, portal } = await parseBody(req, schema);
  const user = await authenticate(email, password, ip);
  if (portal === "staff_admin" && !STAFF_ADMIN_ROLES.has(user.role)) {
    await audit({ id: user.id, role: user.role }, "auth.admin_login_denied", "user", user.id, { portal }, ip);
    throw new ApiError(
      403,
      "Access denied. This portal is for laboratory administrators and collection staff only. Please use Patient Login.",
    );
  }
  const { token, expiresAt } = await createSession(user.id, user.role, req.headers.get("user-agent"));
  return json({ message: "Signed in", data: { id: user.id, name: user.name, email: user.email, role: user.role }, headers: { "Set-Cookie": sessionCookie(token, expiresAt) } });
});
