import { route } from "@/server/http";
import { patientCancelPrescription } from "@/server/services/prescriptions";
import { uuidSchema } from "@/server/validators";

export const POST = route<{ id: string }>({ roles: ["patient"] }, async ({ user, params, ip }) => {
  await patientCancelPrescription(user, uuidSchema.parse(params.id), ip);
  return { message: "Prescription request cancelled" };
});
