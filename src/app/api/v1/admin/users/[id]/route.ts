import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authTokens, sessions, users } from "@/db/schema";
import { ROLES } from "@/lib/constants";
import { hashPassword } from "@/server/auth";
import { adminRoute, ApiError, notFound, parseBody } from "@/server/http";
import { audit } from "@/server/notify";
import { nameSchema, passwordSchema, phoneSchema, text, uuidSchema } from "@/server/validators";

const schema = z.object({ name: nameSchema, phone: phoneSchema.or(z.literal("")), designation: text(80), status: z.enum(["active", "disabled"]), role: z.enum(ROLES), newPassword: passwordSchema, emailVerified: z.literal(true) }).partial();

export const PATCH = adminRoute<{ id: string }>(async ({ req, user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const b = await parseBody(req, schema);
  const [target] = await db.select().from(users).where(and(eq(users.id, id), isNull(users.deletedAt)));
  if (!target) throw notFound("User");
  const isSuper = user.role === "super_admin";
  // Lab admins may only manage staff and patients – never administrator accounts.
  if (!isSuper && (target.role === "admin" || target.role === "super_admin")) throw new ApiError(403, "You cannot manage administrator accounts");
  if (id === user.id && (b.role || b.status || b.emailVerified)) throw new ApiError(403, "You cannot change your own role, status, or verification state");
  if (b.role && b.role !== target.role) {
    if (!isSuper) throw new ApiError(403, "Only a super admin can change roles");
  }
  const set: Partial<typeof users.$inferInsert> = {};
  if (b.name) set.name = b.name;
  if (b.phone !== undefined) set.phone = b.phone || null;
  if (b.designation !== undefined) set.designation = b.designation || null;
  if (b.status) set.status = b.status;
  if (b.role) set.role = b.role;
  if (b.emailVerified) set.emailVerified = true;
  if (b.newPassword) set.passwordHash = await hashPassword(b.newPassword);
  const [u] = await db.update(users).set(set).where(eq(users.id, id)).returning({ id: users.id, role: users.role, status: users.status, name: users.name, emailVerified: users.emailVerified });
  if (b.emailVerified && !target.emailVerified) {
    await db.update(authTokens).set({ usedAt: new Date() }).where(and(eq(authTokens.userId, id), eq(authTokens.type, "email_verification"), isNull(authTokens.usedAt)));
  }
  if (b.status === "disabled" || b.role || b.newPassword) await db.delete(sessions).where(eq(sessions.userId, id));
  const action = b.role && b.role !== target.role ? "user.role_change" : b.emailVerified && !target.emailVerified ? "user.email_verified_manual" : "user.update";
  await audit(user, action, "user", id, { from: target.role, to: u.role, status: u.status, emailVerified: u.emailVerified }, ip);
  return { message: "User updated", data: u };
});
