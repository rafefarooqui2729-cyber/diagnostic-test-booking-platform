import { publicRoute } from "@/server/http";
import { getTestByCode } from "@/server/services/catalog";

export const GET = publicRoute<{ code: string }>({}, async ({ params }) => ({ data: await getTestByCode(params.code) }));
