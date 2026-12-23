import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { supportTickets, users } from "@/db/schema";
import { adminRoute, pageMeta, pageParams } from "@/server/http";
import { escapeLike } from "@/server/util";

export const GET = adminRoute(async ({ url }) => {
  const { page, limit, offset } = pageParams(url);
  const conds: SQL[] = [];
  const st = url.searchParams.get("status");
  if (st) conds.push(eq(supportTickets.status, st as "open"));
  const q = url.searchParams.get("q")?.trim().slice(0, 60);
  if (q) conds.push(or(ilike(supportTickets.reference, `%${escapeLike(q)}%`), ilike(supportTickets.subject, `%${escapeLike(q)}%`))!);
  const where = conds.length ? and(...conds) : undefined;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(supportTickets).where(where);
  const rows = await db
    .select({ id: supportTickets.id, reference: supportTickets.reference, subject: supportTickets.subject, message: supportTickets.message, status: supportTickets.status, response: supportTickets.response, createdAt: supportTickets.createdAt, name: sql<string>`coalesce(${users.name}, ${supportTickets.contactName})`, email: sql<string>`coalesce(${users.email}, ${supportTickets.contactEmail})` })
    .from(supportTickets)
    .leftJoin(users, eq(users.id, supportTickets.userId))
    .where(where)
    .orderBy(desc(supportTickets.createdAt))
    .limit(limit)
    .offset(offset);
  return { data: rows, meta: pageMeta(page, limit, n) };
});
