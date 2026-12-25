import { config } from "@/server/config";
import { publicRoute } from "@/server/http";
import { getLab, getPaymentSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

export const GET = publicRoute({}, async () => {
  const pay = await getPaymentSettings();
  return { data: { lab: await getLab(), payments: { ...pay, online: pay.online && config.razorpay.enabled }, razorpayKeyId: config.razorpay.enabled ? config.razorpay.keyId : null } };
});
