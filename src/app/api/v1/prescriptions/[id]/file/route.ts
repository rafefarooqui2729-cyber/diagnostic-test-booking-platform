import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { prescriptions } from "@/db/schema";
import { sha256 } from "@/server/auth";
import { ApiError, notFound, route } from "@/server/http";
import { audit } from "@/server/notify";
import { fileResponse, storage } from "@/server/storage";
import { uuidSchema } from "@/server/validators";

/** The only way to read a prescription file: authenticated + owner or laboratory admin. Never public. */
export const GET = route<{ id: string }>({ roles: ["patient", "admin", "super_admin"] }, async ({ user, params, url, ip }) => {
  const id = uuidSchema.parse(params.id);
  const conds = [eq(prescriptions.id, id), isNull(prescriptions.deletedAt)];
  if (user.role === "patient") conds.push(eq(prescriptions.userId, user.id));
  const [rx] = await db.select().from(prescriptions).where(and(...conds));
  if (!rx) throw notFound("Prescription");
  const buf = await storage.get(rx.fileKey);
  if (rx.fileSha256 && sha256(buf) !== rx.fileSha256) {
    console.error("[storage:integrity] prescription hash mismatch");
    throw new ApiError(500, "Document integrity check failed");
  }
  if (user.role !== "patient") await audit(user, "prescription.file_view", "prescription", rx.id, { reference: rx.reference }, ip);
  return fileResponse(buf, rx.fileMime, rx.fileName, url.searchParams.get("download") === "1");
});
