import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/server/auth";
import { ApiError, parseBody, route } from "@/server/http";
import { audit } from "@/server/notify";
import { passwordSchema } from "@/server/validators";
import { and, ne } from "drizzle-orm";
import { tokenFromCookieHeader } from "@/server/auth";
import { jwtDecode } from "./decode";

export const POST = route({ limit: { name: "RESET" } }, async ({ req, user, ip }) => {
  const { currentPassword, newPassword } = await parseBody(req, z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema }));
  const [u] = await db.select().from(users).where(eq(users.id, user.id));
  if (!(await verifyPassword(currentPassword, u.passwordHash))) throw new ApiError(403, "Current password is incorrect");
  await db.update(users).set({ passwordHash: await hashPassword(newPassword) }).where(eq(users.id, user.id));
  const sid = jwtDecode(tokenFromCookieHeader(req.headers.get("cookie")));
  if (sid) await db.delete(sessions).where(and(eq(sessions.userId, user.id), ne(sessions.id, sid)));
  await audit(user, "auth.password_change", "user", user.id, {}, ip);
  return { message: "Password changed" };
});
