import { z } from "zod";
import { adminRoute, parseBody } from "@/server/http";
import { reviewPrescription } from "@/server/services/prescriptions";
import { text, uuidSchema } from "@/server/validators";

const schema = z.object({ action: z.enum(["start_review", "request_clarification", "reject"]), note: text(1000).optional(), internalNotes: text(2000).optional() });

export const POST = adminRoute<{ id: string }>(async ({ req, user, params, ip }) => {
  const b = await parseBody(req, schema);
  await reviewPrescription(user, uuidSchema.parse(params.id), b.action, b.note, b.internalNotes, ip);
  return { message: "Prescription updated" };
});
