import { pageParams, route } from "@/server/http";
import { staffBookings } from "@/server/services/orders";

export const GET = route({ roles: ["staff"] }, async ({ user, url }) => {
  const { page, limit, offset } = pageParams(url);
  const scope = url.searchParams.get("scope") === "history" ? "history" : "active";
  const { rows, meta } = await staffBookings(user.id, scope, page, limit, offset);
  return { data: rows, meta };
});
