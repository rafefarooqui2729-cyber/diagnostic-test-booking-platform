import { route } from "@/server/http";
import { listCategories } from "@/server/services/catalog";
import { publicRoute } from "@/server/http";

export const GET = publicRoute({}, async () => ({ data: await listCategories() }));
void route;
