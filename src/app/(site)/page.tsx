import { ArrowRight, CalendarCheck, FileUp, Home, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { TestCard } from "@/components/test-card";
import { FAQS, STEPS } from "@/lib/content";
import { rupees } from "@/lib/constants";
import { listPackages, listTests } from "@/server/services/catalog";
import { getLab } from "@/server/settings";
import { db } from "@/db";
import { serviceAreas } from "@/db/schema";
import { eq } from "drizzle-orm";

export default async function HomePage() {
  const [lab, featured, packs, areas] = await Promise.all([
    getLab(),
    listTests({ sort: "newest" }, 1, 6, 0),
    listPackages(),
    db.select().from(serviceAreas).where(eq(serviceAreas.active, true)).limit(12),
  ]);
  return (
    <>
      <section className="relative overflow-hidden bg-gradient-to-b from-brand-50 to-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:py-20">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-700 ring-1 ring-teal-600/20"><ShieldCheck className="h-3.5 w-3.5" />Prescription-based diagnostic booking</p>
            <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight text-brand-950 sm:text-5xl">Upload your prescription. We take care of the booking.</h1>
            <p className="mt-4 max-w-xl text-lg text-slate-600">Share your doctor&apos;s prescription, review a clear quotation of the prescribed tests, then book home sample collection or a laboratory visit — and track it all online.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/dashboard/upload" className="inline-flex h-12 items-center gap-2 rounded-lg bg-teal-600 px-6 text-base font-medium text-white shadow-sm hover:bg-teal-700"><FileUp className="h-5 w-5" />Upload prescription</Link>
              <Link href="/tests" className="inline-flex h-12 items-center gap-2 rounded-lg border border-slate-300 bg-white px-6 text-base font-medium text-slate-800 hover:bg-slate-50">Browse diagnostic tests</Link>
            </div>
            <p className="mt-4 text-sm text-slate-500">We book the tests your doctor prescribed. We don&apos;t offer diagnosis or medical advice.</p>
          </div>
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="https://images.pexels.com/photos/6285358/pexels-photo-6285358.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200" alt="Healthcare professional collecting a blood sample" className="aspect-[4/3] w-full rounded-3xl object-cover shadow-xl" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6" aria-labelledby="how">
        <h2 id="how" className="text-2xl font-semibold tracking-tight text-slate-900">How it works</h2>
        <ol className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-2xl border border-slate-200 bg-white p-6">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-800 text-sm font-semibold text-white">{i + 1}</span>
              <h3 className="mt-4 font-semibold text-slate-900">{s.title}</h3>
              <p className="mt-1 text-sm text-slate-600">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-7xl px-4 sm:px-6" aria-labelledby="feat">
        <div className="flex items-end justify-between">
          <h2 id="feat" className="text-2xl font-semibold tracking-tight text-slate-900">Featured diagnostic tests</h2>
          <Link href="/tests" className="flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">View all tests <ArrowRight className="h-4 w-4" /></Link>
        </div>
        {featured.rows.length === 0 ? <p className="mt-6 text-sm text-slate-500">The catalogue is being set up. Please check back soon.</p> : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{featured.rows.map((t) => <TestCard key={t.id} t={t} />)}</div>
        )}
      </section>

      {packs.length > 0 && (
        <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6" aria-labelledby="packs">
          <div className="flex items-end justify-between">
            <h2 id="packs" className="text-2xl font-semibold tracking-tight text-slate-900">Popular diagnostic packages</h2>
            <Link href="/packages" className="flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">All packages <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {packs.slice(0, 3).map((p) => (
              <div key={p.id} className="rounded-2xl border border-slate-200 bg-white p-6">
                <h3 className="text-lg font-semibold">{p.name}</h3>
                <p className="mt-1 text-sm text-slate-600">{p.description}</p>
                <p className="mt-3 text-xs text-slate-500">{p.tests.length} tests included</p>
                <p className="mt-3 text-2xl font-semibold">{rupees(p.price)}{p.individualTotal > p.price && <span className="ml-2 text-sm font-normal text-slate-400 line-through">{rupees(p.individualTotal)}</span>}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6">
        <div className="grid items-center gap-8 rounded-3xl bg-brand-900 p-8 text-white md:grid-cols-2 md:p-12">
          <div>
            <h2 className="flex items-center gap-2 text-2xl font-semibold"><Home className="h-6 w-6 text-teal-400" />Home sample collection</h2>
            <p className="mt-3 text-brand-100">Choose a date and a time slot, and a trained collection professional visits your address in serviceable areas. Prefer to walk in? Select a laboratory visit instead — no collection charge.</p>
            <ul className="mt-4 space-y-2 text-sm text-brand-100">
              <li className="flex gap-2"><CalendarCheck className="h-4 w-4 shrink-0 text-teal-400" /> Live slot availability, no overbooking</li>
              <li className="flex gap-2"><CalendarCheck className="h-4 w-4 shrink-0 text-teal-400" /> Real-time order tracking with status timeline</li>
              <li className="flex gap-2"><CalendarCheck className="h-4 w-4 shrink-0 text-teal-400" /> Collection charge: {rupees(lab.homeCollectionCharge)} by default (shown in your quotation)</li>
            </ul>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="https://images.pexels.com/photos/5206977/pexels-photo-5206977.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200" alt="Blood sample collection with gloves and syringe" className="aspect-[16/10] w-full rounded-2xl object-cover" />
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6" aria-labelledby="why">
        <h2 id="why" className="text-2xl font-semibold tracking-tight text-slate-900">Why choose us</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {lab.claims.map((c) => (
            <div key={c.title} className="rounded-2xl border border-slate-200 bg-white p-6">
              <h3 className="font-semibold text-slate-900">{c.title}</h3>
              <p className="mt-1 text-sm text-slate-600">{c.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6" aria-labelledby="areas">
        <h2 id="areas" className="text-2xl font-semibold tracking-tight text-slate-900">Service areas</h2>
        <p className="mt-2 text-sm text-slate-600">Home collection is currently available in these pincodes.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {areas.map((a) => <span key={a.id} className="rounded-full bg-white px-3 py-1 text-sm text-slate-700 ring-1 ring-slate-200">{a.pincode} · {a.area}, {a.city}</span>)}
        </div>
        <Link href="/service-areas" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">Check your pincode <ArrowRight className="h-4 w-4" /></Link>
      </section>

      <section className="mx-auto mt-16 max-w-3xl px-4 sm:px-6" aria-labelledby="faq">
        <h2 id="faq" className="text-2xl font-semibold tracking-tight text-slate-900">Frequently asked questions</h2>
        <div className="mt-6 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
          {FAQS.slice(0, 5).map((f) => (
            <details key={f.q} className="group p-5"><summary className="cursor-pointer list-none font-medium text-slate-900 marker:hidden">{f.q}</summary><p className="mt-2 text-sm text-slate-600">{f.a}</p></details>
          ))}
        </div>
        <Link href="/faq" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">More questions <ArrowRight className="h-4 w-4" /></Link>
      </section>
    </>
  );
}
