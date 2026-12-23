import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { and } from "drizzle-orm";
import { db } from "@/db";
import { orders, supportTickets } from "@/db/schema";
import { ApiError, json, parseBody, route } from "@/server/http";
import { notifyAdmins } from "@/server/notify";
import { makeRef } from "@/server/util";
import { text, uuidSchema } from "@/server/validators";

export const GET = route({ roles: ["patient"] }, async ({ user }) => ({
  data: await db.select().from(supportTickets).where(eq(supportTickets.userId, user.id)).orderBy(desc(supportTickets.createdAt)).limit(50),
}));

export const POST = route({ roles: ["patient"], limit: { name: "PUBLIC" } }, async ({ req, user }) => {
  const b = await parseBody(req, z.object({ subject: text(150).min(3), message: text(3000).min(10), orderId: uuidSchema.nullable().optional() }));
  if (b.orderId) {
    const [o] = await db.select({ id: orders.id }).from(orders).where(and(eq(orders.id, b.orderId), eq(orders.userId, user.id)));
    if (!o) throw new ApiError(422, "Order not found");
  }
  const [t] = await db.insert(supportTickets).values({ reference: makeRef("SUP"), userId: user.id, subject: b.subject, message: b.message, orderId: b.orderId ?? null }).returning();
  await notifyAdmins({ type: "support", title: "New support request", message: `${t.reference}: ${t.subject}`, link: "/admin/support" });
  return json({ status: 201, message: "Your request was sent. We'll respond soon.", data: t });
});
