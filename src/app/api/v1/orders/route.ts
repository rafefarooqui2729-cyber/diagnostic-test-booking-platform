import { json, pageParams, parseBody, route } from "@/server/http";
import { bookingSchema, createOrder, listPatientOrders } from "@/server/services/orders";

export const GET = route({ roles: ["patient"] }, async ({ user, url }) => {
  const { page, limit, offset } = pageParams(url);
  const { rows, meta } = await listPatientOrders(user.id, { q: url.searchParams.get("q")?.slice(0, 50) || undefined, status: url.searchParams.get("status") || undefined }, page, limit, offset);
  return { data: rows, meta };
});

export const POST = route({ roles: ["patient"] }, async ({ req, user, ip }) => {
  const b = await parseBody(req, bookingSchema);
  const { order, duplicate } = await createOrder(user, b, ip);
  return json({ status: duplicate ? 200 : 201, message: duplicate ? "This quotation was already booked" : "Booking placed successfully", data: { id: order.id, reference: order.reference, status: order.status, total: order.total }, meta: { duplicate } });
});
