"use client";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

export function MobileNav({ links, dash, dashLabel = "My dashboard" }: { links: { href: string; label: string }[]; dash: string | null; dashLabel?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lg:hidden">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? "Close menu" : "Open menu"} className="rounded-md p-2 text-slate-700 hover:bg-slate-100">
        {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
      </button>
      {open && (
        <div className="absolute inset-x-0 top-16 border-b border-slate-200 bg-white p-4 shadow-lg">
          <nav aria-label="Mobile" className="flex flex-col gap-1">
            {links.map((l) => <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">{l.label}</Link>)}
            <Link href="/faq" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">FAQ</Link>
            <div className="mt-2 flex gap-2">
              {dash ? <Link href={dash} className="flex-1 rounded-lg bg-brand-800 px-4 py-2.5 text-center text-sm font-medium text-white">{dashLabel}</Link> : (
                <div className="flex w-full flex-col gap-2">
                  <div className="flex gap-2">
                    <Link href="/login" onClick={() => setOpen(false)} className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-center text-sm font-medium">Log in</Link>
                    <Link href="/dashboard/upload" onClick={() => setOpen(false)} className="flex-1 rounded-lg bg-teal-600 px-4 py-2.5 text-center text-sm font-medium text-white">Upload prescription</Link>
                  </div>
                  <Link href="/admin/login" onClick={() => setOpen(false)} className="rounded-lg bg-slate-100 px-4 py-2 text-center text-xs font-medium text-brand-800 hover:bg-slate-200">Admin / Staff Login</Link>
                </div>
              )}
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}
