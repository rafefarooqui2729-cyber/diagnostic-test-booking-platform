import { publicRoute } from "@/server/http";
import { listPackages } from "@/server/services/catalog";

export const GET = publicRoute({}, async () => ({ data: await listPackages() }));
