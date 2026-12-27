import { HeartPulse, Mail, MapPin, Phone, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { currentUser, homeFor } from "@/server/guard";
import { getLab } from "@/server/settings";
import { MobileNav } from "./mobile-nav";

export const NAV = [
  { href: "/tests", label: "Tests" },
  { href: "/packages", label: "Packages" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/service-areas", label: "Service areas" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

export async function SiteHeader() {
  const [user, lab] = await Promise.all([currentUser(), getLab()]);
  const dash = user ? homeFor(user.role) : null;
  const dashLabel = user ? (user.role === "patient" ? "My dashboard" : user.role === "staff" ? "Staff Portal" : "Admin Panel") : "My dashboard";
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-800 text-white"><HeartPulse className="h-5 w-5" /></span>
          <span className="text-lg font-semibold tracking-tight text-brand-900">{lab.name}</span>
        </Link>
        <nav aria-label="Primary" className="hidden items-center gap-6 lg:flex">
          {NAV.map((n) => <Link key={n.href} href={n.href} className="text-sm font-medium text-slate-600 hover:text-brand-800">{n.label}</Link>)}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          {dash ? (
            <Link href={dash} className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white hover:bg-brand-900">{dashLabel}</Link>
          ) : (
            <>
              <Link href="/admin/login" className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-brand-800">
                <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
                Admin / Staff
              </Link>
              <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Log in</Link>
              <Link href="/dashboard/upload" className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">Upload prescription</Link>
            </>
          )}
        </div>
        <MobileNav links={NAV} dash={dash} dashLabel={dashLabel} />
      </div>
    </header>
  );
}

export async function SiteFooter() {
  const lab = await getLab();
  return (
    <footer className="mt-20 bg-brand-950 text-brand-100">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-4">
        <div className="md:col-span-2">
          <p className="flex items-center gap-2 text-lg font-semibold text-white"><HeartPulse className="h-5 w-5 text-teal-400" />{lab.name}</p>
          <p className="mt-3 max-w-md text-sm text-brand-200">{lab.tagline}</p>
          <p className="mt-3 max-w-md text-xs text-brand-300">We are a diagnostics booking service. We do not provide medical advice, diagnosis or treatment. Always consult your doctor about your results.</p>
          {lab.complianceNote && <p className="mt-3 max-w-md text-xs text-brand-300">{lab.complianceNote}</p>}
        </div>
        <div>
          <p className="text-sm font-semibold text-white">Explore</p>
          <ul className="mt-3 space-y-2 text-sm">
            {[...NAV, { href: "/faq", label: "FAQ" }, { href: "/admin/login", label: "Admin / Staff Login" }, { href: "/privacy", label: "Privacy Policy" }, { href: "/terms", label: "Terms & Conditions" }].map((n) => (
              <li key={n.href}><Link href={n.href} className="text-brand-200 hover:text-white">{n.label}</Link></li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-white">Contact</p>
          <ul className="mt-3 space-y-3 text-sm text-brand-200">
            <li className="flex gap-2"><Phone className="mt-0.5 h-4 w-4 shrink-0" />{lab.phone}</li>
            <li className="flex gap-2"><Mail className="mt-0.5 h-4 w-4 shrink-0" />{lab.email}</li>
            <li className="flex gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0" />{lab.address}</li>
            <li className="text-brand-300">{lab.hours}</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-brand-300">© {new Date().getFullYear()} {lab.name}. All rights reserved.</div>
    </footer>
  );
}
