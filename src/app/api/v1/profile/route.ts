import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { addresses, users } from "@/db/schema";
import { json, parseBody, route } from "@/server/http";
import { audit } from "@/server/notify";
import { deleteAccount } from "@/server/services/auth";
import { destroySession, sessionCookie, tokenFromCookieHeader } from "@/server/auth";
import { config } from "@/server/config";
import { dateSchema, nameSchema, phoneSchema } from "@/server/validators";
import { and, isNull } from "drizzle-orm";

const cols = { id: users.id, name: users.name, email: users.email, phone: users.phone, role: users.role, emailVerified: users.emailVerified, dateOfBirth: users.dateOfBirth, gender: users.gender, notifyEmail: users.notifyEmail, designation: users.designation, createdAt: users.createdAt };

export const GET = route({}, async ({ user }) => {
  const [u] = await db.select(cols).from(users).where(eq(users.id, user.id));
  const [addr] = await db.select({ id: addresses.id }).from(addresses).where(and(eq(addresses.userId, user.id), isNull(addresses.deletedAt))).limit(1);
  const completion = [u.name, u.phone, u.dateOfBirth, u.gender, addr, u.emailVerified].filter(Boolean).length;
  return {
    data: {
      ...u,
      completion: Math.round((completion / 6) * 100),
      emailDeliveryConfigured: config.smtp.enabled,
      demoVerificationAvailable: !config.smtp.enabled && config.allowDemoEmailVerification,
    },
  };
});

const patch = z.object({
  name: nameSchema.optional(),
  phone: phoneSchema.optional().or(z.literal("")),
  dateOfBirth: dateSchema.optional().or(z.literal("")),
  gender: z.enum(["female", "male", "other", "prefer_not_to_say"]).optional().or(z.literal("")),
  notifyEmail: z.boolean().optional(),
});
export const PATCH = route({}, async ({ req, user, ip }) => {
  const b = await parseBody(req, patch);
  const [u] = await db
    .update(users)
    .set({ ...(b.name && { name: b.name }), ...(b.phone !== undefined && { phone: b.phone || null }), ...(b.dateOfBirth !== undefined && { dateOfBirth: b.dateOfBirth || null }), ...(b.gender !== undefined && { gender: b.gender || null }), ...(b.notifyEmail !== undefined && { notifyEmail: b.notifyEmail }) })
    .where(eq(users.id, user.id))
    .returning(cols);
  await audit(user, "profile.update", "user", user.id, {}, ip);
  return { message: "Profile updated", data: u };
});

export const DELETE = route({ roles: ["patient"] }, async ({ req, user, ip }) => {
  const { password } = await parseBody(req, z.object({ password: z.string().min(1) }));
  await deleteAccount(user.id, password);
  await destroySession(tokenFromCookieHeader(req.headers.get("cookie")));
  void ip;
  return json({ message: "Your account has been deleted", headers: { "Set-Cookie": sessionCookie("", null) } });
});
