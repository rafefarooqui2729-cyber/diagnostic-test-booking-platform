import { route } from "@/server/http";
import { staffBookingDetail } from "@/server/services/orders";
import { uuidSchema } from "@/server/validators";

export const GET = route<{ id: string }>({ roles: ["staff"] }, async ({ user, params }) => ({ data: await staffBookingDetail(user.id, uuidSchema.parse(params.id)) }));
