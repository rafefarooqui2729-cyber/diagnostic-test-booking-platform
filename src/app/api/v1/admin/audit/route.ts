import { and, desc, eq, gte, ilike, lte, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, users } from "@/db/schema";
import { adminRoute, pageMeta, pageParams } from "@/server/http";
import { escapeLike } from "@/server/util";

export const GET = adminRoute(async ({ user, url }) => {
  const { page, limit, offset } = pageParams(url, 20);
  const conds: SQL[] = [];
  const q = url.searchParams.get("q")?.trim().slice(0, 60);
  if (q) conds.push(ilike(auditLogs.action, `%${escapeLike(q)}%`));
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (from) conds.push(gte(auditLogs.createdAt, new Date(from)));
  if (to) conds.push(lte(auditLogs.createdAt, new Date(to + "T23:59:59")));
  if (url.searchParams.get("security") === "true" && user.role === "super_admin") conds.push(sql`(${auditLogs.action} like 'auth.%' or ${auditLogs.action} like 'user.%' or ${auditLogs.action} like 'settings.%' or ${auditLogs.action} like 'payment.invalid%')`);
  const where = conds.length ? and(...conds) : undefined;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(auditLogs).where(where);
  const rows = await db
    .select({ id: auditLogs.id, action: auditLogs.action, entity: auditLogs.entity, entityId: auditLogs.entityId, meta: auditLogs.meta, ip: auditLogs.ip, actorRole: auditLogs.actorRole, actorName: users.name, createdAt: auditLogs.createdAt })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorId))
    .where(where)
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit)
    .offset(offset);
  return { data: rows, meta: pageMeta(page, limit, n) };
});
