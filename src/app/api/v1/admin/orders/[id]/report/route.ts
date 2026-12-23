import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { ApiError, assertUploadSize, notFound, route } from "@/server/http";
import { ADMIN_ROLES } from "@/lib/constants";
import { audit } from "@/server/notify";
import { newStorageKey, storage, validateUpload } from "@/server/storage";
import { uuidSchema } from "@/server/validators";

/** Upload a diagnostic report (PDF/image) for an order. Stored encrypted & private. */
export const POST = route<{ id: string }>({ roles: ADMIN_ROLES }, async ({ req, user, params, ip }) => {
  const id = uuidSchema.parse(params.id);
  const [o] = await db.select().from(orders).where(eq(orders.id, id));
  if (!o) throw notFound("Order");
  if (["cancelled", "pending_confirmation"].includes(o.status)) throw new ApiError(409, "Reports can only be uploaded for confirmed orders");
  assertUploadSize(req);
  const form = await req.formData().catch(() => { throw new ApiError(400, "Expected multipart form data"); });
  const file = await validateUpload(form.get("file"));
  const key = newStorageKey("reports");
  await storage.put(key, file.buffer);
  try {
    await db.update(orders).set({ reportKey: key, reportName: file.name, reportMime: file.mime, reportUploadedAt: new Date() }).where(eq(orders.id, id));
  } catch (e) {
    await storage.remove(key); // failure recovery: do not leave an orphan encrypted object
    throw e;
  }
  if (o.reportKey) await storage.remove(o.reportKey);
  await audit(user, "report.upload", "order", id, { reference: o.reference }, ip);
  return { message: "Report uploaded. Mark the order as Report Ready to release it to the patient." };
});
