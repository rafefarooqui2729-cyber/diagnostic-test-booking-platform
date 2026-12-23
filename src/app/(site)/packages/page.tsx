import Link from "next/link";
import { PageShell } from "@/components/prose";
import { rupees } from "@/lib/constants";
import { listPackages } from "@/server/services/catalog";

export const metadata = { title: "Diagnostic packages" };
export default async function Packages() {
  const packs = await listPackages();
  return (
    <PageShell title="Diagnostic packages" intro="Grouped tests at a package price. Packages are offered by the laboratory and are not medical recommendations — ask your doctor which tests you need.">
      {packs.length === 0 ? <p>No packages are available right now.</p> : (
        <div className="grid gap-5 md:grid-cols-2">
          {packs.map((p) => (
            <div key={p.id} className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="!mt-0 text-xl font-semibold">{p.name}</h2>
              <p className="mt-1 text-sm text-slate-600">{p.description}</p>
              <p className="mt-3 text-2xl font-semibold">{rupees(p.price)} {p.individualTotal > p.price && <span className="text-sm font-normal text-slate-400 line-through">{rupees(p.individualTotal)}</span>}</p>
              <ul className="mt-3 grid gap-1 text-sm">{p.tests.map((t) => <li key={t.testId}><Link href={`/tests/${t.code}`} className="text-brand-700 hover:underline">{t.name}</Link></li>)}</ul>
              <Link href="/dashboard/upload" className="mt-4 inline-block rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">Upload prescription to book</Link>
            </div>
          ))}
        </div>
      )}
    </PageShell>
  );
}
