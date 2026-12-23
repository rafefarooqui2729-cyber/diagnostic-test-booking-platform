import { z } from "zod";
import { parseBody, route } from "@/server/http";
import { patientRespond } from "@/server/services/prescriptions";
import { text, uuidSchema } from "@/server/validators";

export const POST = route<{ id: string }>({ roles: ["patient"] }, async ({ req, user, params, ip }) => {
  const { message } = await parseBody(req, z.object({ message: text(1000).min(3) }));
  await patientRespond(user, uuidSchema.parse(params.id), message, ip);
  return { message: "Response sent to the laboratory" };
});
