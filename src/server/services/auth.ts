import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { addresses, authTokens, sessions, users } from "@/db/schema";
import { config } from "../config";
import { hashPassword, randomToken, sha256, verifyPassword } from "../auth";
import { ApiError } from "../http";
import { audit, notifyAdmins, sendEmail } from "../notify";

const DUMMY_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcwe.N2O9PYr8Y7m5lq5g7yq5nZ8a5l7qkFK";

async function issueToken(userId: string, type: "password_reset" | "email_verification", ttlMs: number) {
  const raw = randomToken();
  await db.insert(authTokens).values({ userId, type, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + ttlMs) });
  return raw;
}

export async function registerPatient(input: { name: string; email: string; phone?: string; password: string }, ip: string) {
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email));
  if (existing) throw new ApiError(409, "An account with this email already exists", [{ field: "email", message: "Email already registered" }]);
  const [user] = await db
    .insert(users)
    .values({ name: input.name, email: input.email, phone: input.phone || null, passwordHash: await hashPassword(input.password), role: "patient" })
    .returning();
  const raw = await issueToken(user.id, "email_verification", 48 * 3600 * 1000);
  const link = `${config.appUrl}/verify-email?token=${raw}`;
  void sendEmail(user.email, "Verify your email address", `Welcome! Verify your email: ${link}`, { previewLink: link });
  await audit({ id: user.id, role: "patient" }, "auth.register", "user", user.id, {}, ip);
  return user;
}

export async function authenticate(email: string, password: string, ip: string) {
  const [user] = await db.select().from(users).where(and(eq(users.email, email), isNull(users.deletedAt)));
  if (!user) {
    await verifyPassword(password, DUMMY_HASH); // equalise timing
    throw new ApiError(401, "Invalid email or password");
  }
  // Demo accounts are for local development only; never allow them on a public deployment.
  // ALLOW_DEMO_LOGIN=true is strictly for local `next start` rehearsals (never set on Render).
  if (user.isDemo && config.isProd && process.env.ALLOW_DEMO_LOGIN !== "true") {
    await audit(user, "auth.demo_blocked", "user", user.id, {}, ip);
    throw new ApiError(403, "This account has been disabled. Contact the laboratory.");
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new ApiError(429, "Account temporarily locked after repeated failed sign-ins. Try again later.");
  }
  const okPw = await verifyPassword(password, user.passwordHash);
  if (!okPw) {
    const failed = user.failedLogins + 1;
    await db
      .update(users)
      .set({ failedLogins: failed >= 5 ? 0 : failed, lockedUntil: failed >= 5 ? new Date(Date.now() + 15 * 60000) : null })
      .where(eq(users.id, user.id));
    await audit({ id: user.id, role: user.role }, "auth.login_failed", "user", user.id, {}, ip);
    throw new ApiError(401, "Invalid email or password");
  }
  if (user.status !== "active") throw new ApiError(403, "This account has been disabled. Contact the laboratory.");
  await db.update(users).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(users.id, user.id));
  await audit({ id: user.id, role: user.role }, "auth.login", "user", user.id, {}, ip);
  return user;
}

export async function requestPasswordReset(email: string): Promise<string | null> {
  const [user] = await db.select().from(users).where(and(eq(users.email, email), isNull(users.deletedAt), eq(users.status, "active")));
  if (!user || (user.isDemo && config.isProd && process.env.ALLOW_DEMO_LOGIN !== "true")) return null;
  const raw = await issueToken(user.id, "password_reset", 60 * 60 * 1000);
  const link = `${config.appUrl}/reset-password?token=${raw}`;
  void sendEmail(user.email, "Reset your password", `Use this link within 1 hour to reset your password: ${link}\nIf you did not request this, ignore this email.`, { previewLink: link });
  await audit({ id: user.id, role: user.role }, "auth.password_reset_requested", "user", user.id);
  return link;
}

export async function resetPassword(token: string, password: string) {
  const newHash = await hashPassword(password);
  let userId = "";
  await db.transaction(async (tx) => {
    // Row-lock the token so concurrent requests with the same link cannot both consume it.
    const [t] = await tx
      .select()
      .from(authTokens)
      .where(and(eq(authTokens.tokenHash, sha256(token)), eq(authTokens.type, "password_reset"), isNull(authTokens.usedAt), gt(authTokens.expiresAt, new Date())))
      .for("update");
    if (!t) throw new ApiError(400, "This reset link is invalid or has expired");
    userId = t.userId;
    await tx.update(authTokens).set({ usedAt: new Date() }).where(eq(authTokens.id, t.id));
    await tx.update(users).set({ passwordHash: newHash, failedLogins: 0, lockedUntil: null }).where(eq(users.id, t.userId));
    await tx.delete(sessions).where(eq(sessions.userId, t.userId)); // sign out everywhere
  });
  await audit(null, "auth.password_reset", "user", userId);
}

export async function verifyEmail(token: string) {
  await db.transaction(async (tx) => {
    const [t] = await tx
      .select()
      .from(authTokens)
      .where(and(eq(authTokens.tokenHash, sha256(token)), eq(authTokens.type, "email_verification"), isNull(authTokens.usedAt), gt(authTokens.expiresAt, new Date())))
      .for("update");
    if (!t) throw new ApiError(400, "This verification link is invalid or has expired");
    await tx.update(authTokens).set({ usedAt: new Date() }).where(eq(authTokens.id, t.id));
    await tx.update(users).set({ emailVerified: true }).where(eq(users.id, t.userId));
  });
}

/** Patient-initiated account deletion: scrubs personal data, keeps clinical/order records for retention. */
export async function deleteAccount(userId: string, password: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user || !(await verifyPassword(password, user.passwordHash))) throw new ApiError(403, "Password is incorrect");
  const active = await db.execute<{ c: number }>(
    // active orders block deletion
    sql`select count(*)::int as c from orders where user_id = ${userId} and status not in ('completed','cancelled')`,
  );
  if ((active.rows[0]?.c ?? 0) > 0) throw new ApiError(409, "You have active orders. Complete or cancel them before deleting your account.");
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ email: `deleted+${userId}@invalid.local`, name: "Deleted user", phone: null, dateOfBirth: null, gender: null, status: "disabled", deletedAt: new Date(), passwordHash: await hashPassword(randomToken()) })
      .where(eq(users.id, userId));
    await tx.update(addresses).set({ deletedAt: new Date() }).where(eq(addresses.userId, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
  });
  await audit({ id: userId, role: "patient" }, "account.deleted", "user", userId, { retention: "orders and prescriptions retained, personal data scrubbed" });
  await notifyAdmins({ type: "account", title: "Patient account deleted", message: "A patient deleted their account. Clinical records are retained under the retention policy." });
}
