import { z } from "zod";
import { adminRoute, ApiError, parseBody } from "@/server/http";
import { audit } from "@/server/notify";
import { getLab, getPaymentSettings, setSetting } from "@/server/settings";
import { emailSchema, text } from "@/server/validators";

const schema = z.object({
  lab: z.object({
    name: text(100).min(2), tagline: text(200), phone: text(30).min(5), email: emailSchema, address: text(300), hours: text(100), privacyContact: text(120),
    homeCollectionCharge: z.coerce.number().int().min(0).max(5000),
    complianceNote: text(300),
    claims: z.array(z.object({ title: text(80).min(2), text: text(300).min(2) })).max(8),
  }).optional(),
  payments: z.object({ cash_on_collection: z.boolean(), pay_at_lab: z.boolean(), online: z.boolean() }).optional(),
});

export const GET = adminRoute(async () => ({ data: { lab: await getLab(), payments: await getPaymentSettings() } }));
export const PUT = adminRoute(async ({ req, user, ip }) => {
  const b = await parseBody(req, schema);
  if (b.payments && !b.payments.cash_on_collection && !b.payments.pay_at_lab && !b.payments.online) throw new ApiError(422, "Enable at least one payment method");
  if (b.lab) await setSetting("lab", b.lab);
  if (b.payments) await setSetting("payments", b.payments);
  await audit(user, "settings.update", "settings", null, { keys: Object.keys(b) }, ip);
  return { message: "Settings saved", data: { lab: await getLab(), payments: await getPaymentSettings() } };
});
