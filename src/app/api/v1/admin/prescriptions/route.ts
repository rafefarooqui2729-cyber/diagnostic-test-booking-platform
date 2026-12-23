import { adminRoute, pageParams } from "@/server/http";
import { adminListPrescriptions } from "@/server/services/prescriptions";

export const GET = adminRoute(async ({ url }) => {
  const { page, limit, offset } = pageParams(url);
  const s = url.searchParams;
  const { rows, meta } = await adminListPrescriptions({ status: s.get("status") || undefined, q: s.get("q")?.slice(0, 80) || undefined, from: s.get("from") || undefined, to: s.get("to") || undefined }, page, limit, offset);
  return { data: rows, meta };
});
