import { adminRoute } from "@/server/http";
import { dashboardStats } from "@/server/services/stats";

export const GET = adminRoute(async ({ url }) => ({ data: await dashboardStats(url.searchParams.get("from") || undefined, url.searchParams.get("to") || undefined) }));
