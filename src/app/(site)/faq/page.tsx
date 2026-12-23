import { PageShell } from "@/components/prose";
import { FAQS } from "@/lib/content";

export const metadata = { title: "FAQ" };
export default function Faq() {
  return (
    <PageShell title="Frequently asked questions">
      <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
        {FAQS.map((f) => <details key={f.q} className="p-5"><summary className="cursor-pointer font-medium text-slate-900">{f.q}</summary><p className="mt-2 text-sm text-slate-600">{f.a}</p></details>)}
      </div>
    </PageShell>
  );
}
