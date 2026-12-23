import { Clock, Droplets, Home, Utensils } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToList } from "@/components/add-to-list";
import { TestCard } from "@/components/test-card";
import { rupees } from "@/lib/constants";
import { getTestByCode } from "@/server/services/catalog";

export default async function TestDetails({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const data = await getTestByCode(code).catch(() => null);
  if (!data) notFound();
  const { test: t, related } = data;
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <Link href="/tests" className="text-sm text-brand-700 hover:underline">← All tests</Link>
      <div className="mt-4 grid gap-8 md:grid-cols-3">
        <div className="md:col-span-2">
          <p className="text-xs font-medium uppercase tracking-wide text-teal-700">{t.categoryName}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-brand-950">{t.name}</h1>
          <p className="mt-1 text-sm text-slate-500">Test code {t.code}</p>
          <p className="mt-5 text-slate-700">{t.description || "Details for this test are provided by the laboratory."}</p>
          <dl className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200"><dt className="flex items-center gap-2 text-xs text-slate-500"><Droplets className="h-4 w-4" />Sample type</dt><dd className="mt-1 font-medium">{t.sampleType}</dd></div>
            <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200"><dt className="flex items-center gap-2 text-xs text-slate-500"><Clock className="h-4 w-4" />Report turnaround</dt><dd className="mt-1 font-medium">{t.turnaround}</dd></div>
            <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200"><dt className="flex items-center gap-2 text-xs text-slate-500"><Utensils className="h-4 w-4" />Fasting</dt><dd className="mt-1 font-medium">{t.fastingRequired ? `Required${t.fastingHours ? ` (about ${t.fastingHours} hours)` : ""}` : "Not required"}</dd></div>
            <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200"><dt className="flex items-center gap-2 text-xs text-slate-500"><Home className="h-4 w-4" />Home collection</dt><dd className="mt-1 font-medium">{t.homeCollection ? "Available" : "Laboratory visit only"}</dd></div>
          </dl>
          {t.preparation && <div className="mt-6 rounded-xl bg-brand-50 p-4 text-sm text-brand-900"><p className="font-medium">Preparation</p><p className="mt-1">{t.preparation}</p></div>}
          <p className="mt-6 text-xs text-slate-500">This information is for booking purposes only and is not medical advice. Follow your doctor&apos;s and the laboratory&apos;s instructions.</p>
        </div>
        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-6">
          <p className="text-sm text-slate-500">Price</p>
          <p className="text-3xl font-semibold">{rupees(t.price)}</p>
          <div className="mt-4 space-y-2">
            {t.available ? <AddToList testId={t.id} size="md" /> : <p className="text-sm font-medium text-amber-700">Currently unavailable</p>}
            <Link href="/dashboard/upload" className="block rounded-lg border border-slate-300 px-4 py-2 text-center text-sm font-medium hover:bg-slate-50">Upload prescription</Link>
          </div>
        </aside>
      </div>
      {related.length > 0 && (
        <section className="mt-12"><h2 className="text-xl font-semibold">Other tests in {t.categoryName}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">{related.map((r) => <TestCard key={r.id} t={r} />)}</div></section>
      )}
    </div>
  );
}
