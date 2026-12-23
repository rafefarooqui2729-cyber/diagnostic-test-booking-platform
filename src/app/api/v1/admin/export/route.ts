import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, orders, payments, tests, users, categories } from "@/db/schema";
import { adminRoute, ApiError } from "@/server/http";
import { audit } from "@/server/notify";
import { toCsv } from "@/server/util";

export const GET = adminRoute(async ({ user, url, ip }) => {
  const type = url.searchParams.get("type");
  let rows: Record<string, unknown>[] = [];
  if (type === "orders") {
    rows = await db.select({ reference: orders.reference, status: orders.status, method: orders.method, collectionDate: orders.collectionDate, subtotal: orders.subtotal, collectionCharge: orders.collectionCharge, discount: orders.discount, total: orders.total, paymentMethod: orders.paymentMethod, paymentStatus: orders.paymentStatus, createdAt: orders.createdAt }).from(orders).orderBy(desc(orders.createdAt)).limit(10000);
  } else if (type === "payments") {
    rows = await db.select({ reference: payments.reference, order: orders.reference, method: payments.method, status: payments.status, amount: payments.amount, refunded: payments.refundedAmount, paidAt: payments.paidAt }).from(payments).innerJoin(orders, eq(orders.id, payments.orderId)).orderBy(desc(payments.createdAt)).limit(10000);
  } else if (type === "patients") {
    rows = await db.select({ name: users.name, email: users.email, phone: users.phone, emailVerified: users.emailVerified, registered: users.createdAt }).from(users).where(eq(users.role, "patient")).orderBy(desc(users.createdAt)).limit(10000);
  } else if (type === "tests") {
    rows = await db.select({ code: tests.code, name: tests.name, category: categories.name, price: tests.price, sampleType: tests.sampleType, available: tests.available, active: tests.active }).from(tests).innerJoin(categories, eq(categories.id, tests.categoryId)).limit(10000);
  } else if (type === "audit" && user.role === "super_admin") {
    rows = await db.select({ time: auditLogs.createdAt, action: auditLogs.action, entity: auditLogs.entity, entityId: auditLogs.entityId, actorRole: auditLogs.actorRole }).from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(10000);
  } else throw new ApiError(400, "Unknown or unauthorised export type");
  await audit(user, "export.csv", "export", type, { rows: rows.length }, ip);
  return new Response(rows.length ? toCsv(rows) : "no data", { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${type}-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
});
