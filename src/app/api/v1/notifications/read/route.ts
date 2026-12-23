import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { parseBody, route } from "@/server/http";
import { uuidSchema } from "@/server/validators";

export const POST = route({}, async ({ req, user }) => {
  const b = await parseBody(req, z.object({ ids: z.array(uuidSchema).max(100).optional() }));
  const where = and(eq(notifications.userId, user.id), isNull(notifications.readAt), b.ids?.length ? inArray(notifications.id, b.ids) : undefined);
  await db.update(notifications).set({ readAt: new Date() }).where(where);
  return { message: "Marked as read" };
});
