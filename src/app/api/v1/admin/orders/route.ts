import { adminRoute, pageParams } from "@/server/http";
import { listAdminOrders } from "@/server/services/orders";

export const GET = adminRoute(async ({ url }) => {
  const { page, limit, offset } = pageParams(url);
  const s = url.searchParams;
  const g = (k: string) => s.get(k) || undefined;
  const { rows, meta } = await listAdminOrders({ q: g("q")?.slice(0, 80), status: g("status"), from: g("from"), to: g("to"), staffId: g("staffId"), paymentStatus: g("paymentStatus"), method: g("method") }, page, limit, offset);
  return { data: rows, meta };
});
