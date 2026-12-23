"use client";
import { Bell, CalendarClock, ClipboardList, CreditCard, FileText, FlaskConical, HeartPulse, Home, LayoutDashboard, LifeBuoy, ListChecks, LogOut, MapPin, Menu, Package, Receipt, ScrollText, Search, Settings, ShieldCheck, ShoppingBag, ShoppingCart, Stethoscope, Upload, User, Users, BarChart3, X, ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { api, useApi } from "@/lib/client";
import { cx } from "./ui";

const ICONS = { Bell, CalendarClock, ClipboardList, CreditCard, FileText, FlaskConical, Home, LayoutDashboard, LifeBuoy, ListChecks, MapPin, Package, Receipt, ScrollText, Settings, ShieldCheck, ShoppingBag, ShoppingCart, Stethoscope, Upload, User, Users, BarChart3 };
export interface NavItem { href: string; label: string; icon: keyof typeof ICONS; exact?: boolean }

export function DashboardShell({ nav, user, roleLabel, notificationsHref, searchHref, children }: {
  nav: NavItem[]; user: { name: string; email: string }; roleLabel: string; notificationsHref: string; searchHref?: string; children: ReactNode;
}) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [q, setQ] = useState("");
  const unread = useApi<unknown>("/notifications?limit=1");
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(false);
  }, [path]);
  useEffect(() => {
    const h = (e: MouseEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const logout = async () => {
    try {
      await api("/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } catch {
      toast.error("Could not sign out. Please try again.");
    }
  };
  const active = (n: NavItem) => (n.exact ? path === n.href : path === n.href || path.startsWith(n.href + "/"));
  const sidebar = (
    <nav aria-label="Main" className="flex h-full flex-col gap-1 overflow-y-auto px-3 py-4">
      <Link href="/" className="mb-4 flex items-center gap-2 px-2 text-white">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500"><HeartPulse className="h-5 w-5" /></span>
        <span className="text-base font-semibold">CarePoint</span>
      </Link>
      {nav.map((n) => {
        const Icon = ICONS[n.icon];
        return (
          <Link key={n.href} href={n.href} aria-current={active(n) ? "page" : undefined} className={cx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition", active(n) ? "bg-white/15 text-white" : "text-brand-100 hover:bg-white/10 hover:text-white")}>
            <Icon className="h-4 w-4" />{n.label}
          </Link>
        );
      })}
      <button onClick={logout} className="mt-auto flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-brand-100 hover:bg-white/10 hover:text-white"><LogOut className="h-4 w-4" />Logout</button>
    </nav>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 bg-brand-900 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-brand-900">
            <button onClick={() => setOpen(false)} aria-label="Close menu" className="absolute right-3 top-3 rounded-md p-1 text-white"><X className="h-5 w-5" /></button>
            {sidebar}
          </aside>
        </div>
      )}
      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
        <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden"><Menu className="h-5 w-5" /></button>
        {searchHref ? (
          <form className="relative hidden max-w-sm flex-1 sm:block" role="search" onSubmit={(e) => { e.preventDefault(); router.push(`${searchHref}?q=${encodeURIComponent(q)}`); }}>
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search orders by reference or patient" placeholder="Search orders, patients…" className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none" />
          </form>
        ) : <div className="flex-1" />}
        <div className="flex-1" />
        <Link href={notificationsHref} aria-label="Notifications" className="relative rounded-full p-2 text-slate-600 hover:bg-slate-100">
          <Bell className="h-5 w-5" />
          {!!unread.meta?.unread && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">{unread.meta.unread > 9 ? "9+" : unread.meta.unread}</span>}
        </Link>
        <div ref={menuRef} className="relative">
          <button onClick={() => setMenu((m) => !m)} aria-haspopup="menu" aria-expanded={menu} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-100">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-600 text-sm font-semibold text-white">{user.name.charAt(0).toUpperCase()}</span>
            <span className="hidden text-left sm:block"><span className="block text-sm font-medium leading-4">{user.name}</span><span className="text-xs text-slate-500">{roleLabel}</span></span>
            <ChevronDown className="h-4 w-4 text-slate-400" />
          </button>
          {menu && (
            <div role="menu" className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
              <p className="truncate px-3 py-2 text-xs text-slate-500">{user.email}</p>
              <Link role="menuitem" href="/" className="block rounded-lg px-3 py-2 text-sm hover:bg-slate-50">Public website</Link>
              <button role="menuitem" onClick={logout} className="block w-full rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50">Logout</button>
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4 sm:p-6">{children}</main>
    </div>
  );
}
