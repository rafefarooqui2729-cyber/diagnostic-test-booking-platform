import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { invoices, orders, users } from "@/db/schema";
import { adminRoute, pageMeta, pageParams } from "@/server/http";

export const GET = adminRoute(async ({ url }) => {
  const { page, limit, offset } = pageParams(url);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(invoices);
  const rows = await db
    .select({ id: invoices.id, number: invoices.number, orderId: orders.id, orderRef: orders.reference, patient: users.name, total: invoices.total, issuedAt: invoices.issuedAt, paymentStatus: orders.paymentStatus })
    .from(invoices)
    .innerJoin(orders, eq(orders.id, invoices.orderId))
    .innerJoin(users, eq(users.id, invoices.userId))
    .orderBy(desc(invoices.issuedAt))
    .limit(limit)
    .offset(offset);
  return { data: rows, meta: pageMeta(page, limit, n) };
});
