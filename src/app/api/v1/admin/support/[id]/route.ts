import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { supportTickets } from "@/db/schema";
import { TICKET_STATUSES } from "@/lib/constants";
import { adminRoute, notFound, parseBody } from "@/server/http";
import { audit, notify } from "@/server/notify";
import { text, uuidSchema } from "@/server/validators";

export const PATCH = adminRoute<{ id: string }>(async ({ req, user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const b = await parseBody(req, z.object({ status: z.enum(TICKET_STATUSES), response: text(2000).optional() }));
  const [t] = await db.update(supportTickets).set({ status: b.status, ...(b.response && { response: b.response, respondedBy: user.id }) }).where(eq(supportTickets.id, id)).returning();
  if (!t) throw notFound("Ticket");
  await audit(user, "support.update", "support_ticket", id, { status: b.status }, ip);
  if (t.userId && b.response) await notify(t.userId, { type: "support", title: "Support replied", message: `We replied to ${t.reference}.`, link: "/dashboard/support" });
  return { message: "Ticket updated", data: t };
});
