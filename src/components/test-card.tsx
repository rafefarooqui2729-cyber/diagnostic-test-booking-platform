import { Clock, Droplets, Home, Utensils } from "lucide-react";
import Link from "next/link";
import { rupees } from "@/lib/constants";
import { AddToList } from "./add-to-list";

export interface TestCardData { id: string; code: string; name: string; categoryName: string; price: number; sampleType: string; turnaround: string; fastingRequired: boolean; homeCollection: boolean; available: boolean }

export function TestCard({ t }: { t: TestCardData }) {
  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition hover:border-brand-200 hover:shadow-md">
      <p className="text-xs font-medium uppercase tracking-wide text-teal-700">{t.categoryName}</p>
      <Link href={`/tests/${t.code}`} className="mt-1 text-base font-semibold text-slate-900 hover:text-brand-700">{t.name}</Link>
      <p className="mt-0.5 text-xs text-slate-500">Code {t.code}</p>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <li className="flex items-center gap-1"><Droplets className="h-3.5 w-3.5" />{t.sampleType}</li>
        <li className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{t.turnaround}</li>
        {t.fastingRequired && <li className="flex items-center gap-1"><Utensils className="h-3.5 w-3.5" />Fasting</li>}
        {t.homeCollection && <li className="flex items-center gap-1"><Home className="h-3.5 w-3.5" />Home collection</li>}
      </ul>
      <div className="mt-auto flex items-end justify-between pt-4">
        <p className="text-lg font-semibold text-slate-900">{rupees(t.price)}</p>
        {t.available ? <AddToList testId={t.id} /> : <span className="text-xs font-medium text-amber-700">Currently unavailable</span>}
      </div>
    </div>
  );
}
