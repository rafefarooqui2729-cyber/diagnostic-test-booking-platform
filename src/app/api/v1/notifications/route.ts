import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { pageMeta, pageParams, route } from "@/server/http";

export const GET = route({}, async ({ user, url }) => {
  const { page, limit, offset } = pageParams(url, 15);
  const unreadOnly = url.searchParams.get("unread") === "true";
  const where = and(eq(notifications.userId, user.id), unreadOnly ? isNull(notifications.readAt) : undefined);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(notifications).where(where);
  const [{ unread }] = await db.select({ unread: sql<number>`count(*)::int` }).from(notifications).where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
  const rows = await db.select().from(notifications).where(where).orderBy(desc(notifications.createdAt)).limit(limit).offset(offset);
  return { data: rows, meta: { ...pageMeta(page, limit, n), unread } };
});
