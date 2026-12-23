import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { ApiError, notFound, route } from "@/server/http";
import { audit } from "@/server/notify";
import { fileResponse, storage } from "@/server/storage";
import { uuidSchema } from "@/server/validators";

/** Reports are only downloadable by the owning patient once released (or by lab admins). */
export const GET = route<{ id: string }>({ roles: ["patient", "admin", "super_admin"] }, async ({ user, params, ip, url }) => {
  const id = uuidSchema.parse(params.id);
  const [o] = await db.select().from(orders).where(user.role === "patient" ? and(eq(orders.id, id), eq(orders.userId, user.id)) : eq(orders.id, id));
  if (!o) throw notFound("Order");
  if (!o.reportKey || !o.reportMime || !o.reportName) throw new ApiError(404, "No report has been uploaded for this order");
  if (user.role === "patient" && !["report_ready", "completed"].includes(o.status)) throw new ApiError(403, "Your report is not available yet");
  await audit(user, "report.view", "order", o.id, {}, ip);
  return fileResponse(await storage.get(o.reportKey), o.reportMime, o.reportName, url.searchParams.get("download") === "1");
});
