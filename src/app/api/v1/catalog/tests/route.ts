import { pageParams, publicRoute } from "@/server/http";
import { listTests } from "@/server/services/catalog";

const num = (v: string | null) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);

export const GET = publicRoute({}, async ({ url }) => {
  const { page, limit, offset } = pageParams(url, 12);
  const sp = url.searchParams;
  const { rows, meta } = await listTests(
    { q: sp.get("q")?.trim().slice(0, 100) || undefined, category: sp.get("category") || undefined, minPrice: num(sp.get("minPrice")), maxPrice: num(sp.get("maxPrice")), availableOnly: sp.get("available") === "true", homeOnly: sp.get("home") === "true", sort: sp.get("sort") || undefined },
    page, limit, offset,
  );
  return { data: rows, meta };
});
