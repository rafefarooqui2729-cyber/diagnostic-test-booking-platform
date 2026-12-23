import { ApiError, publicRoute } from "@/server/http";
import { slotAvailability } from "@/server/services/orders";
import { dateSchema } from "@/server/validators";

export const GET = publicRoute({}, async ({ url }) => {
  const parsed = dateSchema.safeParse(url.searchParams.get("date"));
  if (!parsed.success) throw new ApiError(422, "A valid date (YYYY-MM-DD) is required");
  return { data: await slotAvailability(parsed.data) };
});
