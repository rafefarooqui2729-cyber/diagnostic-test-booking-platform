import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { authTokens, users } from "@/db/schema";
import { config } from "@/server/config";
import { ApiError, route } from "@/server/http";
import { audit } from "@/server/notify";

/** Explicit opt-in demo email verification for portfolio deployments without SMTP.
 *  - Requires an authenticated session and verifies ONLY the signed-in user.
 *  - Disabled unless ALLOW_DEMO_EMAIL_VERIFICATION=true.
 *  - Refused when SMTP is configured (use the real emailed verification link instead).
 *  - Never exposes verification tokens, secrets, or arbitrary account activation. */
export const POST = route({ limit: { name: "RESET" } }, async ({ user, ip }) => {
  if (!config.allowDemoEmailVerification) {
    throw new ApiError(403, "Demo email verification is disabled on this server");
  }
  if (config.smtp.enabled) {
    throw new ApiError(409, "Email delivery is enabled. Use the verification link sent to your inbox.");
  }
  if (user.emailVerified) {
    return { message: "Email is already verified", data: { emailVerified: true } };
  }
  await db.transaction(async (tx) => {
    await tx.update(users).set({ emailVerified: true }).where(eq(users.id, user.id));
    await tx
      .update(authTokens)
      .set({ usedAt: new Date() })
      .where(and(eq(authTokens.userId, user.id), eq(authTokens.type, "email_verification"), isNull(authTokens.usedAt)));
  });
  await audit(user, "auth.demo_email_verified", "user", user.id, { mode: "demo_no_smtp" }, ip);
  return { message: "Email marked as verified for demo use", data: { emailVerified: true } };
});
