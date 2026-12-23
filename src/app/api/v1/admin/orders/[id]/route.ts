import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { ORDER_STATUSES } from "@/lib/constants";
import { adminRoute, parseBody } from "@/server/http";
import { audit } from "@/server/notify";
import { adminOrderDetail, assignStaff, changeStatus, rescheduleOrder } from "@/server/services/orders";
import { dateSchema, text, uuidSchema } from "@/server/validators";

export const GET = adminRoute<{ id: string }>(async ({ params }) => ({ data: await adminOrderDetail(uuidSchema.parse(params.id)) }));

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status"), to: z.enum(ORDER_STATUSES), remarks: text(500).optional() }),
  z.object({ action: z.literal("assign"), staffId: uuidSchema }),
  z.object({ action: z.literal("reschedule"), date: dateSchema, slotId: uuidSchema, remarks: text(300).optional() }),
  z.object({ action: z.literal("notes"), adminNotes: text(2000) }),
]);

export const PATCH = adminRoute<{ id: string }>(async ({ req, user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const b = await parseBody(req, schema);
  if (b.action === "status") await changeStatus(user, id, b.to, { remarks: b.remarks, ip });
  else if (b.action === "assign") await assignStaff(user, id, b.staffId, ip);
  else if (b.action === "reschedule") await rescheduleOrder(user, id, b.date, b.slotId, b.remarks, ip);
  else {
    await db.update(orders).set({ adminNotes: b.adminNotes }).where(eq(orders.id, id));
    await audit(user, "order.notes", "order", id, {}, ip);
  }
  return { message: "Order updated", data: await adminOrderDetail(id) };
});
