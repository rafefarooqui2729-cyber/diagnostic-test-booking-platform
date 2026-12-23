import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "crypto";
import { and, eq, gt } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import type { Role } from "@/lib/constants";
import { config } from "./config";

export const COOKIE_NAME = "dx_session";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  emailVerified: boolean;
  phone: string | null;
}

export const hashPassword = (pw: string) => bcrypt.hash(pw, 12);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);
export const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
export const randomToken = () => randomBytes(32).toString("hex");

export async function createSession(userId: string, role: Role, userAgent?: string | null) {
  const expiresAt = new Date(Date.now() + config.sessionHours * 3600 * 1000);
  const [s] = await db.insert(sessions).values({ userId, expiresAt, userAgent: userAgent?.slice(0, 200) }).returning({ id: sessions.id });
  const token = await new SignJWT({ sid: s.id, role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(config.jwtSecret);
  return { token, expiresAt };
}

export function sessionCookie(token: string, expires: Date | null) {
  const parts = [`${COOKIE_NAME}=${token}`, "Path=/", "HttpOnly", "SameSite=Lax"];
  if (config.cookieSecure) parts.push("Secure");
  if (expires) parts.push(`Expires=${expires.toUTCString()}`, `Max-Age=${Math.max(0, Math.floor((expires.getTime() - Date.now()) / 1000))}`);
  else parts.push("Expires=Thu, 01 Jan 1970 00:00:00 GMT", "Max-Age=0");
  return parts.join("; ");
}

export async function getUserFromToken(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, config.jwtSecret, { algorithms: ["HS256"] });
    const sid = payload.sid as string | undefined;
    if (!sid || !payload.sub) return null;
    const [row] = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        status: users.status,
        emailVerified: users.emailVerified,
        phone: users.phone,
        deletedAt: users.deletedAt,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.id, sid), eq(sessions.userId, payload.sub), gt(sessions.expiresAt, new Date())));
    if (!row || row.status !== "active" || row.deletedAt) return null;
    return { id: row.id, email: row.email, name: row.name, role: row.role, emailVerified: row.emailVerified, phone: row.phone };
  } catch {
    return null;
  }
}

export function tokenFromCookieHeader(header: string | null | undefined): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE_NAME) return v.join("=");
  }
  return null;
}

export const getSessionUserFromCookieHeader = (header: string | null) => getUserFromToken(tokenFromCookieHeader(header));

export async function destroySession(token: string | null) {
  if (!token) return;
  try {
    const { payload } = await jwtVerify(token, config.jwtSecret, { algorithms: ["HS256"] });
    if (payload.sid) await db.delete(sessions).where(eq(sessions.id, payload.sid as string));
  } catch {
    /* expired/invalid token – nothing to destroy */
  }
}
