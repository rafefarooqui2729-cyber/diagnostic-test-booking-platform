import { z } from "zod";
import { assertUploadSize, json, pageParams, rateLimit, route, ApiError } from "@/server/http";
import { config } from "@/server/config";
import { createPrescription, listPatientPrescriptions } from "@/server/services/prescriptions";
import { validateUpload } from "@/server/storage";
import { text, uuidSchema } from "@/server/validators";

export const GET = route({ roles: ["patient"] }, async ({ user, url }) => {
  const { page, limit, offset } = pageParams(url);
  const { rows, meta } = await listPatientPrescriptions(user.id, page, limit, offset, url.searchParams.get("status") || undefined, url.searchParams.get("q")?.slice(0, 50) || undefined);
  return { data: rows, meta };
});

const fields = z.object({
  addressId: uuidSchema.optional().or(z.literal("")),
  notes: text(1000).optional(),
  consent: z.literal("true", { error: "You must confirm the upload consent" }),
  privacy: z.literal("true", { error: "You must accept the privacy notice" }),
  tests: z.string().optional(),
});
const testsSchema = z.array(z.object({ testId: uuidSchema, quantity: z.coerce.number().int().min(1).max(10) })).max(40);

export const POST = route({ roles: ["patient"] }, async ({ req, user, ip }) => {
  rateLimit(`UPLOAD:${user.id}`, config.rate("UPLOAD"), 60 * 60 * 1000);
  assertUploadSize(req);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError(400, "Expected multipart form data");
  }
  const f = fields.parse({ addressId: form.get("addressId") ?? undefined, notes: (form.get("notes") as string) ?? undefined, consent: form.get("consent"), privacy: form.get("privacy"), tests: (form.get("tests") as string) ?? undefined });
  let requested: z.infer<typeof testsSchema> = [];
  if (f.tests) {
    try {
      requested = testsSchema.parse(JSON.parse(f.tests));
    } catch {
      throw new ApiError(422, "Invalid test list");
    }
  }
  const file = await validateUpload(form.get("file"));
  const rx = await createPrescription(user, { addressId: f.addressId || null, notes: f.notes, requestedTestIds: requested, consent: true }, file, ip);
  return json({ status: 201, message: "Prescription uploaded successfully", data: { id: rx.id, reference: rx.reference, status: rx.status } });
});
