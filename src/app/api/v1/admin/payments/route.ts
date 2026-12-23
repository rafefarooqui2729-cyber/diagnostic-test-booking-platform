import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { orders, payments, users } from "@/db/schema";
import type { PaymentStatus } from "@/lib/constants";
import { adminRoute, pageMeta, pageParams } from "@/server/http";
import { escapeLike } from "@/server/util";

export const GET = adminRoute(async ({ url }) => {
  const { page, limit, offset } = pageParams(url);
  const conds: SQL[] = [];
  const st = url.searchParams.get("status");
  if (st) conds.push(eq(payments.status, st as PaymentStatus));
  const q = url.searchParams.get("q")?.trim().slice(0, 60);
  if (q) conds.push(or(ilike(payments.reference, `%${escapeLike(q)}%`), ilike(orders.reference, `%${escapeLike(q)}%`), ilike(users.name, `%${escapeLike(q)}%`))!);
  const where = conds.length ? and(...conds) : undefined;
  const base = (sel: typeof db.select) => sel;
  void base;
  const cnt = db.select({ n: sql<number>`count(*)::int` }).from(payments).innerJoin(orders, eq(orders.id, payments.orderId)).innerJoin(users, eq(users.id, payments.userId));
  const [{ n }] = await (where ? cnt.where(where) : cnt);
  const sel = db
    .select({ id: payments.id, reference: payments.reference, orderId: orders.id, orderRef: orders.reference, patient: users.name, method: payments.method, status: payments.status, amount: payments.amount, refundedAmount: payments.refundedAmount, paidAt: payments.paidAt, createdAt: payments.createdAt })
    .from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .innerJoin(users, eq(users.id, payments.userId));
  const rows = await (where ? sel.where(where) : sel).orderBy(desc(payments.createdAt)).limit(limit).offset(offset);
  return { data: rows, meta: pageMeta(page, limit, n) };
});
