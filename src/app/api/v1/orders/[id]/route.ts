import { route } from "@/server/http";
import { patientOrderDetail } from "@/server/services/orders";
import { uuidSchema } from "@/server/validators";

export const GET = route<{ id: string }>({ roles: ["patient"] }, async ({ user, params }) => ({ data: await patientOrderDetail(user.id, uuidSchema.parse(params.id)) }));
