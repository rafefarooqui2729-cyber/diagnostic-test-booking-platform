import { createSession, sessionCookie } from "@/server/auth";
import { config } from "@/server/config";
import { json, parseBody, publicRoute } from "@/server/http";
import { registerPatient } from "@/server/services/auth";
import { registerSchema } from "@/server/validators";

export const POST = publicRoute({ limit: { name: "REGISTER" } }, async ({ req, ip }) => {
  const body = await parseBody(req, registerSchema);
  const user = await registerPatient(body, ip);
  const { token, expiresAt } = await createSession(user.id, user.role, req.headers.get("user-agent"));
  const emailSent = config.smtp.enabled;
  const demoVerify = !emailSent && config.allowDemoEmailVerification;
  const message = emailSent
    ? "Account created. Check your email to verify your address."
    : demoVerify
      ? "Account created. Email delivery is not configured on this demo; you can verify your account from your dashboard."
      : "Account created. Email verification is currently unavailable because email delivery is not configured.";
  return json({
    status: 201,
    message,
    data: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      verificationEmailSent: emailSent,
      demoVerificationAvailable: demoVerify,
    },
    headers: { "Set-Cookie": sessionCookie(token, expiresAt) },
  });
});
