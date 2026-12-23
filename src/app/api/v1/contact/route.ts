import { z } from "zod";
import { db } from "@/db";
import { supportTickets } from "@/db/schema";
import { json, parseBody, publicRoute } from "@/server/http";
import { notifyAdmins } from "@/server/notify";
import { makeRef } from "@/server/util";
import { emailSchema, nameSchema, text } from "@/server/validators";

export const POST = publicRoute({ limit: { name: "PUBLIC" } }, async ({ req, user }) => {
  const b = await parseBody(req, z.object({ name: nameSchema, email: emailSchema, subject: text(150).min(3), message: text(3000).min(10) }));
  const [t] = await db.insert(supportTickets).values({ reference: makeRef("SUP"), userId: user?.id ?? null, contactName: b.name, contactEmail: b.email, subject: b.subject, message: b.message }).returning({ reference: supportTickets.reference });
  await notifyAdmins({ type: "support", title: "New contact message", message: `${t.reference}: ${b.subject}`, link: "/admin/support" });
  return json({ status: 201, message: "Thanks! We received your message.", data: t });
});
