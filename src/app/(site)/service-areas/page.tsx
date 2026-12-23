import { eq } from "drizzle-orm";
import { db } from "@/db";
import { serviceAreas } from "@/db/schema";
import { PageShell } from "@/components/prose";
import { PincodeChecker } from "./checker";

export const metadata = { title: "Service areas" };
export default async function ServiceAreas() {
  const areas = await db.select().from(serviceAreas).where(eq(serviceAreas.active, true)).orderBy(serviceAreas.city, serviceAreas.pincode);
  const byCity = areas.reduce<Record<string, typeof areas>>((m, a) => ((m[a.city] ??= []).push(a), m), {});
  return (
    <PageShell title="Service areas" intro="Home sample collection is available in the pincodes below. Laboratory visits are available to everyone.">
      <PincodeChecker />
      {Object.keys(byCity).length === 0 ? <p>Service areas will be announced soon.</p> : Object.entries(byCity).map(([city, list]) => (
        <section key={city}><h2 className="!mt-6">{city}</h2><div className="mt-2 flex flex-wrap gap-2">{list.map((a) => <span key={a.id} className="rounded-full bg-white px-3 py-1 text-sm ring-1 ring-slate-200">{a.pincode} · {a.area}</span>)}</div></section>
      ))}
    </PageShell>
  );
}
