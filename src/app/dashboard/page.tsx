"use client";
import { ArrowRight, CalendarClock, ClipboardList, CreditCard, FileUp, Receipt, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Card, CardHeader, EmptyState, Skeleton, StatCard, StatusBadge, Table, Td } from "@/components/ui";
import { api, fmtDate, useApi } from "@/lib/client";
import { rupees } from "@/lib/constants";

interface Rx { id: string; reference: string; status: string; createdAt: string }
interface Ord { id: string; reference: string; status: string; collectionDate: string; slotStart: string; slotEnd: string; total: number; paymentStatus: string; method: string; paymentMethod: string }
interface N { id: string; title: string; message: string; link: string | null }

export default function PatientDashboard() {
  const me = useApi<{ name: string; completion: number; emailVerified: boolean; emailDeliveryConfigured?: boolean; demoVerificationAvailable?: boolean }>("/profile");
  const [verifying, setVerifying] = useState(false);
  const rx = useApi<Rx[]>("/prescriptions?limit=50");
  const orders = useApi<Ord[]>("/orders?limit=50");
  const notes = useApi<N[]>("/notifications?limit=4");
  const loading = !me.data || !rx.data || !orders.data;
  const today = new Date().toISOString().slice(0, 10);
  const active = orders.data?.filter((o) => !["completed", "cancelled"].includes(o.status)) ?? [];
  const pendingRx = rx.data?.filter((r) => ["submitted", "under_review", "requires_clarification"].includes(r.status)) ?? [];
  const quotes = rx.data?.filter((r) => r.status === "quote_ready") ?? [];
  const toBook = rx.data?.filter((r) => r.status === "patient_accepted") ?? [];
  const upcoming = active.filter((o) => o.collectionDate >= today).sort((a, b) => a.collectionDate.localeCompare(b.collectionDate));
  const due = orders.data?.filter((o) => ["pending", "initiated", "failed"].includes(o.paymentStatus) && o.status !== "cancelled").reduce((s, o) => s + o.total, 0) ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-brand-900 to-brand-700 p-6 text-white">
        <div>
          <p className="text-sm text-brand-100">Welcome back</p>
          <h1 className="text-2xl font-semibold">{me.data?.name ?? <span className="inline-block h-7 w-40 skeleton align-middle" />}</h1>
          {me.data && me.data.completion < 100 && (
            <div className="mt-3 max-w-xs">
              <div className="flex justify-between text-xs text-brand-100"><span>Profile {me.data.completion}% complete</span><Link href="/dashboard/profile" className="underline">Complete</Link></div>
              <div className="mt-1 h-1.5 rounded-full bg-white/20"><div className="h-1.5 rounded-full bg-teal-400" style={{ width: `${me.data.completion}%` }} /></div>
            </div>
          )}
        </div>
        <Link href="/dashboard/upload"><Button variant="accent" size="lg"><FileUp className="h-5 w-5" />Upload prescription</Button></Link>
      </div>
      {me.data && !me.data.emailVerified && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>
            {me.data.emailDeliveryConfigured
              ? "Please verify your email address using the link we sent to your inbox."
              : me.data.demoVerificationAvailable
                ? "Email delivery is not configured on this demo deployment, so no verification email was sent. You can verify this demo account now."
                : "Email verification is currently unavailable because email delivery (SMTP) is not configured. Contact the laboratory administrator to verify your account if needed."}
          </span>
          {!me.data.emailDeliveryConfigured && me.data.demoVerificationAvailable && (
            <Button
              size="sm"
              variant="secondary"
              loading={verifying}
              onClick={async () => {
                setVerifying(true);
                try {
                  await api("/auth/demo-verify-email", { method: "POST" });
                  toast.success("Email verified for demo use.");
                  me.reload();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Verification failed");
                } finally {
                  setVerifying(false);
                }
              }}
            >
              Verify for demo
            </Button>
          )}
        </div>
      )}

      {loading ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Active orders" value={active.length} icon={<ShoppingBag className="h-4 w-4" />} />
          <StatCard label="Pending reviews" value={pendingRx.length} icon={<ClipboardList className="h-4 w-4" />} />
          <StatCard label="Quotes awaiting you" value={quotes.length} icon={<Receipt className="h-4 w-4" />} />
          <StatCard label="Payment due" value={rupees(due)} icon={<CreditCard className="h-4 w-4" />} hint="Across unpaid orders" />
        </div>
      )}

      {(quotes.length > 0 || toBook.length > 0) && (
        <Card><CardHeader title="Action needed" />
          <ul className="divide-y divide-slate-100">
            {quotes.map((r) => <li key={r.id} className="flex items-center justify-between px-5 py-3 text-sm"><span>Quotation ready for <b>{r.reference}</b></span><Link href={`/dashboard/prescriptions/${r.id}`} className="font-medium text-brand-700 hover:underline">Review quote <ArrowRight className="inline h-4 w-4" /></Link></li>)}
            {toBook.map((r) => <li key={r.id} className="flex items-center justify-between px-5 py-3 text-sm"><span>Accepted quote for <b>{r.reference}</b> – book your collection</span><Link href={`/dashboard/prescriptions/${r.id}`} className="font-medium text-brand-700 hover:underline">Book now <ArrowRight className="inline h-4 w-4" /></Link></li>)}
          </ul>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Upcoming collections" />
          {!orders.data ? <Skeleton className="m-5 h-20" /> : upcoming.length === 0 ? <EmptyState icon={<CalendarClock className="h-6 w-6" />} title="No upcoming collections" text="Once you book, your collection appears here." /> : (
            <ul className="divide-y divide-slate-100">{upcoming.map((o) => <li key={o.id} className="flex items-center justify-between px-5 py-3"><div><p className="text-sm font-medium">{fmtDate(o.collectionDate)} · {o.slotStart}–{o.slotEnd}</p><p className="text-xs text-slate-500">{o.reference} · {o.method === "home" ? "Home collection" : "Lab visit"}</p></div><div className="flex items-center gap-3"><StatusBadge status={o.status} /><Link href={`/dashboard/orders/${o.id}`} className="text-sm text-brand-700 hover:underline">Track</Link></div></li>)}</ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Notifications" action={<Link href="/dashboard/notifications" className="text-sm text-brand-700 hover:underline">All</Link>} />
          {!notes.data ? <Skeleton className="m-5 h-20" /> : notes.data.length === 0 ? <p className="p-5 text-sm text-slate-500">Nothing new.</p> : (
            <ul className="divide-y divide-slate-100">{notes.data.map((n) => <li key={n.id} className="px-5 py-3"><p className="text-sm font-medium">{n.title}</p><p className="text-xs text-slate-500">{n.message}</p></li>)}</ul>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Recent orders" action={<Link href="/dashboard/orders" className="text-sm text-brand-700 hover:underline">View all</Link>} />
        {!orders.data ? <Skeleton className="m-5 h-24" /> : orders.data.length === 0 ? <EmptyState title="No orders yet" text="Upload a prescription to get started." action={<Link href="/dashboard/upload"><Button>Upload prescription</Button></Link>} /> : (
          <Table head={["Reference", "Collection", "Status", "Payment", "Total"]}>
            {orders.data.slice(0, 5).map((o) => <tr key={o.id}><Td><Link href={`/dashboard/orders/${o.id}`} className="font-medium text-brand-700 hover:underline">{o.reference}</Link></Td><Td>{fmtDate(o.collectionDate)}</Td><Td><StatusBadge status={o.status} /></Td><Td><StatusBadge status={o.paymentStatus} /></Td><Td>{rupees(o.total)}</Td></tr>)}
          </Table>
        )}
      </Card>
    </div>
  );
}
