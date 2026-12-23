import Link from "next/link";
import { PageShell } from "@/components/prose";
import { STEPS } from "@/lib/content";

export const metadata = { title: "How it works" };
export default function HowItWorks() {
  return (
    <PageShell title="How it works" intro="From prescription to report in four steps.">
      <ol className="space-y-4">
        {STEPS.map((s, i) => (
          <li key={s.title} className="!ml-0 flex gap-4 rounded-2xl border border-slate-200 bg-white p-5 !list-none">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-800 font-semibold text-white">{i + 1}</span>
            <div><h3 className="font-semibold text-slate-900">{s.title}</h3><p className="text-sm text-slate-600">{s.text}</p></div>
          </li>
        ))}
      </ol>
      <h2>Prescription statuses explained</h2>
      <ul><li><b>Submitted / Under review</b> – our team is reading your prescription.</li><li><b>Requires clarification</b> – we need a little more information from you.</li><li><b>Quote ready</b> – review the tests and prices, then accept or decline.</li><li><b>Converted to order</b> – your booking has been placed.</li></ul>
      <Link href="/dashboard/upload" className="inline-block rounded-lg bg-teal-600 px-5 py-3 font-medium text-white hover:bg-teal-700">Upload prescription</Link>
    </PageShell>
  );
}
