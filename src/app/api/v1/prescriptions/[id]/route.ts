import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { prescriptions } from "@/db/schema";
import { route } from "@/server/http";
import { adminPrescriptionDetail, patientPrescriptionDetail } from "@/server/services/prescriptions";
import { uuidSchema } from "@/server/validators";

void and; void eq; void db; void prescriptions;
export const GET = route<{ id: string }>({ roles: ["patient", "admin", "super_admin"] }, async ({ user, params }) => {
  const id = uuidSchema.parse(params.id);
  return { data: user.role === "patient" ? await patientPrescriptionDetail(user.id, id) : await adminPrescriptionDetail(id) };
});
