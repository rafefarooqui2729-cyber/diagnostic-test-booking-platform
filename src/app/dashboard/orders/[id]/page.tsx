"use client";
import { CalendarClock, CheckCircle2, Download, FileText, LifeBuoy } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, use, useState } from "react";
import { toast } from "sonner";
import { OrderTimeline } from "@/components/order-timeline";
import { QuoteView } from "@/components/quote-view";
import { SlotPicker } from "@/components/slot-picker";
import { Button, Card, CardHeader, ConfirmDialog, ErrorState, Modal, PageHeader, Skeleton, StatusBadge } from "@/components/ui";
import { api, fmtDate, useApi } from "@/lib/client";
import { PAYMENT_METHOD_LABELS, type OrderStatus, type PaymentMethod, rupees } from "@/lib/constants";

interface D {
  order: { id: string; reference: string; status: OrderStatus; method: "home" | "lab"; collectionDate: string; contactPhone: string; instructions: string | null; addressSnapshot: Record<string, string> | null; subtotal: number; collectionCharge: number; discount: number; total: number; paymentMethod: PaymentMethod; paymentStatus: string; reportReady: boolean };
  slot: { startTime: string; endTime: string };
  staffName: string | null; canCancel: boolean; canReschedule: boolean;
  items: { id: string; name: string; code: string | null; quantity: number; unitPrice: number; preparation: string | null }[];
  history: { id: string; toStatus: OrderStatus; remarks: string | null; createdAt: string; byName?: string | null }[];
  payments: { id: string; reference: string; method: string; status: string; amount: number; refundedAmount: number }[];
}
interface RzpResponse { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: { error?: { description?: string } }) => void) => void } } }

function loadRazorpay() {
  return new Promise<boolean>((res) => {
    if (window.Razorpay) return res(true);
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => res(true); s.onerror = () => res(false);
    document.body.appendChild(s);
  });
}

function Content({ id }: { id: string }) {
  const confirmed = useSearchParams().get("confirmed");
  const { data, loading, error, reload } = useApi<D>(`/orders/${id}`);
  const [dlg, setDlg] = useState<"cancel" | "resched" | null>(null);
  const [rs, setRs] = useState({ date: "", slotId: "" });
  const [paying, setPaying] = useState(false);
  if (loading && !data) return <Skeleton className="h-96" />;
  if (error || !data) return <ErrorState message={error?.message ?? "Order not found"} retry={reload} />;
  const { order: o, slot } = data;
  const needsPay = o.paymentMethod === "online" && !["paid", "refunded", "partially_refunded"].includes(o.paymentStatus) && !["cancelled", "completed"].includes(o.status);

  const pay = async () => {
    setPaying(true);
    try {
      if (!(await loadRazorpay())) throw new Error("Could not load the payment window. Check your connection.");
      const init = await api<{ keyId: string; providerOrderId: string; amount: number; currency: string; reference: string }>("/payments", { body: { orderId: id } });
      const rz = new window.Razorpay!({
        key: init.data.keyId, amount: init.data.amount, currency: init.data.currency, order_id: init.data.providerOrderId, name: "Diagnostics booking", description: `Order ${init.data.reference}`,
        handler: async (r: RzpResponse) => { try { await api("/payments/verify", { body: r }); toast.success("Payment verified"); } catch (e) { toast.error(e instanceof Error ? e.message : "Verification failed"); } finally { reload(); setPaying(false); } },
        modal: { ondismiss: () => setPaying(false) },
      });
      rz.on("payment.failed", (r) => { api("/payments/failed", { body: { razorpay_order_id: init.data.providerOrderId, reason: r.error?.description } }).catch(() => undefined).finally(reload); toast.error(r.error?.description ?? "Payment failed"); });
      rz.open();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not start payment"); setPaying(false); }
  };

  return (
    <div className="space-y-6">
      {confirmed && <div role="status" className="flex items-start gap-3 rounded-2xl bg-emerald-50 p-5 text-emerald-900"><CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0" /><div><p className="font-semibold">Booking placed – reference {o.reference}</p><p className="text-sm">The laboratory will confirm your booking shortly. You&apos;ll be notified of every update.</p></div></div>}
      <PageHeader title={`Order ${o.reference}`} subtitle={`${o.method === "home" ? "Home collection" : "Laboratory visit"} · ${fmtDate(o.collectionDate)} · ${slot.startTime}–${slot.endTime}`} action={<StatusBadge status={o.status} />} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1"><CardHeader title="Tracking" /><div className="p-5"><OrderTimeline status={o.status} method={o.method} history={data.history} /></div></Card>
        <div className="space-y-6 lg:col-span-2">
          <Card><CardHeader title="Booking details" />
            <dl className="grid gap-4 p-5 text-sm sm:grid-cols-2">
              <div><dt className="text-slate-500">Collection</dt><dd className="font-medium"><CalendarClock className="mr-1 inline h-4 w-4" />{fmtDate(o.collectionDate)}, {slot.startTime}–{slot.endTime}</dd></div>
              <div><dt className="text-slate-500">Contact</dt><dd className="font-medium">{o.contactPhone}</dd></div>
              {o.addressSnapshot && <div className="sm:col-span-2"><dt className="text-slate-500">Address</dt><dd className="font-medium">{o.addressSnapshot.line1}{o.addressSnapshot.line2 ? `, ${o.addressSnapshot.line2}` : ""}, {o.addressSnapshot.city} {o.addressSnapshot.pincode}</dd></div>}
              {data.staffName && <div><dt className="text-slate-500">Collection professional</dt><dd className="font-medium">{data.staffName}</dd></div>}
              {o.instructions && <div className="sm:col-span-2"><dt className="text-slate-500">Your instructions</dt><dd>{o.instructions}</dd></div>}
            </dl>
            <div className="flex flex-wrap gap-2 border-t border-slate-100 p-4">
              {data.canReschedule && <Button variant="secondary" size="sm" onClick={() => setDlg("resched")}>Reschedule</Button>}
              {data.canCancel && <Button variant="ghost" size="sm" className="text-red-600" onClick={() => setDlg("cancel")}>Cancel booking</Button>}
              {!data.canCancel && ["pending_confirmation", "confirmed", "staff_assigned", "collection_scheduled"].includes(o.status) && <p className="text-xs text-slate-500">It&apos;s too close to your slot to change online.</p>}
              <Link href="/dashboard/support"><Button variant="ghost" size="sm"><LifeBuoy className="h-4 w-4" />Contact support</Button></Link>
            </div>
          </Card>
          <Card><CardHeader title="Tests & amount" /><div className="py-2"><QuoteView items={data.items.map((i) => ({ ...i, notes: null }))} subtotal={o.subtotal} collectionCharge={o.collectionCharge} discount={o.discount} total={o.total} /></div></Card>
          <Card><CardHeader title="Payment" action={<StatusBadge status={o.paymentStatus} />} />
            <div className="space-y-3 p-5 text-sm">
              <p>Method: <b>{PAYMENT_METHOD_LABELS[o.paymentMethod]}</b> · Amount: <b>{rupees(o.total)}</b></p>
              {needsPay && <Button variant="accent" loading={paying} onClick={pay}>Pay {rupees(o.total)} online</Button>}
              {o.paymentMethod !== "online" && o.paymentStatus === "pending" && <p className="text-slate-600">{o.paymentMethod === "cash_on_collection" ? "Pay in cash to the collection professional." : "Pay at the laboratory when you visit."}</p>}
              {data.payments.some((p) => p.refundedAmount > 0) && <p className="text-slate-600">Refunded: {rupees(data.payments.reduce((s, p) => s + p.refundedAmount, 0))}</p>}
              {o.status !== "cancelled" && <a href={`/api/v1/orders/${id}/invoice`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline"><FileText className="h-4 w-4" />View invoice</a>}
            </div>
          </Card>
          <Card><CardHeader title="Report" />
            <div className="p-5 text-sm">{o.reportReady ? <a href={`/api/v1/orders/${id}/report?download=1`}><Button><Download className="h-4 w-4" />Download report</Button></a> : <p className="text-slate-600">Your report isn&apos;t ready yet. You&apos;ll be notified when it is released.</p>}</div></Card>
        </div>
      </div>
      <ConfirmDialog open={dlg === "cancel"} onClose={() => setDlg(null)} title="Cancel this booking?" askReason danger confirmLabel="Cancel booking" message="Paid amounts are refunded according to the laboratory's process." onConfirm={async (reason) => { await api(`/orders/${id}/cancel`, { body: { reason } }); toast.success("Booking cancelled"); reload(); }} />
      <Modal open={dlg === "resched"} onClose={() => setDlg(null)} title="Reschedule collection">
        <SlotPicker date={rs.date} slotId={rs.slotId} onChange={(date, slotId) => setRs({ date, slotId })} />
        <div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={() => setDlg(null)}>Close</Button>
          <Button disabled={!rs.slotId} onClick={async () => { try { await api(`/orders/${id}/reschedule`, { body: rs }); toast.success("Booking rescheduled"); setDlg(null); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>Confirm new time</Button></div>
      </Modal>
    </div>
  );
}
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense fallback={<Skeleton className="h-96" />}><Content id={id} /></Suspense>;
}
