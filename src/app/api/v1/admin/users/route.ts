import { and, desc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ROLES, type Role } from "@/lib/constants";
import { hashPassword } from "@/server/auth";
import { adminRoute, ApiError, json, pageMeta, pageParams, parseBody } from "@/server/http";
import { audit } from "@/server/notify";
import { escapeLike } from "@/server/util";
import { emailSchema, nameSchema, passwordSchema, phoneSchema, text } from "@/server/validators";

const cols = { id: users.id, name: users.name, email: users.email, phone: users.phone, role: users.role, status: users.status, designation: users.designation, emailVerified: users.emailVerified, lastLoginAt: users.lastLoginAt, createdAt: users.createdAt, isDemo: users.isDemo };

export const GET = adminRoute(async ({ user, url }) => {
  const { page, limit, offset } = pageParams(url);
  const conds: SQL[] = [isNull(users.deletedAt)];
  const role = url.searchParams.get("role");
  if (user.role !== "super_admin") conds.push(or(eq(users.role, "patient"), eq(users.role, "staff"))!); // lab admins never see admin accounts
  if (role && (ROLES as readonly string[]).includes(role)) conds.push(eq(users.role, role as Role));
  const q = url.searchParams.get("q")?.trim().slice(0, 80);
  if (q) conds.push(or(ilike(users.name, `%${escapeLike(q)}%`), ilike(users.email, `%${escapeLike(q)}%`), ilike(users.phone, `%${escapeLike(q)}%`))!);
  const where = and(...conds);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(users).where(where);
  const rows = await db.select(cols).from(users).where(where).orderBy(desc(users.createdAt)).limit(limit).offset(offset);
  return { data: rows, meta: pageMeta(page, limit, n) };
});

const createSchema = z.object({ name: nameSchema, email: emailSchema, phone: phoneSchema.optional().or(z.literal("")), password: passwordSchema, role: z.enum(["staff", "admin", "super_admin"]), designation: text(80).optional() });

export const POST = adminRoute(async ({ req, user, ip }) => {
  const b = await parseBody(req, createSchema);
  if (b.role !== "staff" && user.role !== "super_admin") throw new ApiError(403, "Only a super admin can create administrator accounts");
  const [u] = await db.insert(users).values({ name: b.name, email: b.email, phone: b.phone || null, designation: b.designation || null, role: b.role, passwordHash: await hashPassword(b.password), emailVerified: true }).returning(cols);
  await audit(user, "user.create", "user", u.id, { role: u.role }, ip);
  return json({ status: 201, message: "Account created", data: u });
});
