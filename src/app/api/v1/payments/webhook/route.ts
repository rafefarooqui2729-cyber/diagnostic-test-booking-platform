import { publicRoute } from "@/server/http";
import { handleWebhook } from "@/server/services/payments";

/** Razorpay webhook. Authenticated by HMAC signature (no cookies/CSRF). Duplicate events are ignored. */
export const POST = publicRoute({}, async ({ req }) => {
  const raw = await req.text();
  const res = await handleWebhook(raw, req.headers.get("x-razorpay-signature"), req.headers.get("x-razorpay-event-id"));
  return { message: res.duplicate ? "Duplicate event ignored" : "Processed" };
});
