"use client";
import { FileText, Upload } from "lucide-react";
import { use, useRef, useState } from "react";
import { toast } from "sonner";
import { OrderTimeline } from "@/components/order-timeline";
import { QuoteView } from "@/components/quote-view";
import { SlotPicker } from "@/components/slot-picker";
import { Button, Card, CardHeader, ConfirmDialog, ErrorState, Modal, PageHeader, Select, Skeleton, StatusBadge, Textarea } from "@/components/ui";
import { api, fmtDate, uploadForm, useApi } from "@/lib/client";
import { PAYMENT_METHOD_LABELS, labelOf, rupees, type OrderStatus, type PaymentMethod } from "@/lib/constants";

interface D {
  order: { id: string; reference: string; status: OrderStatus; method: "home" | "lab"; collectionDate: string; contactPhone: string; instructions: string | null; addressSnapshot: Record<string, string> | null; subtotal: number; collectionCharge: number; discount: number; total: number; paymentMethod: PaymentMethod; paymentStatus: string; adminNotes: string | null; reportReady: boolean; staffId: string | null };
  slot: { startTime: string; endTime: string };
  patient: { name: string; email: string; phone: string | null };
  staff: { id: string; name: string } | null;
  allowedNext: OrderStatus[];
  items: { id: string; name: string; code: string | null; quantity: number; unitPrice: number; preparation: string | null }[];
  history: { id: string; toStatus: OrderStatus; remarks: string | null; createdAt: string; byName?: string | null }[];
}
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, loading, error, reload, } = useApi<D>(`/admin/orders/${id}`);
  const staff = useApi<{ id: string; name: string; status: string }[]>("/admin/users?role=staff&limit=100");
  const [next, setNext] = useState<OrderStatus | null>(null);
  const [resched, setResched] = useState(false);
  const [rs, setRs] = useState({ date: "", slotId: "" });
  const [staffId, setStaffId] = useState("");
  const [notes, setNotes] = useState<string | null>(null);
  const [upl, setUpl] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  if (loading && !data) return <Skeleton className="h-96" />;
  if (error || !data) return <ErrorState message={error?.message ?? "Order not found"} retry={reload} />;
  const { order: o } = data;
  const patch = async (body: Record<string, unknown>, ok: string) => { try { await api(`/admin/orders/${id}`, { method: "PATCH", body }); toast.success(ok); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); throw e; } };
  const needsReason = next === "cancelled" || next === "collection_failed";
  const closed = ["cancelled", "completed"].includes(o.status);
  return (
    <div className="space-y-6">
      <PageHeader title={`Order ${o.reference}`} subtitle={`${o.method === "home" ? "Home collection" : "Lab visit"} · ${fmtDate(o.collectionDate)} · ${data.slot.startTime}–${data.slot.endTime}`} action={<div className="flex items-center gap-2"><StatusBadge status={o.status} /><a href={`/api/v1/orders/${id}/invoice`} target="_blank" rel="noopener noreferrer"><Button variant="secondary" size="sm"><FileText className="h-4 w-4" />Invoice</Button></a></div>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <Card><CardHeader title="Update status" />
            <div className="space-y-3 p-5">
              {data.allowedNext.length === 0 ? <p className="text-sm text-slate-500">This order is closed – no further transitions.</p> : (
                <div className="flex flex-wrap gap-2">{data.allowedNext.filter((s) => s !== "staff_assigned").map((s) => <Button key={s} size="sm" variant={s === "cancelled" || s === "collection_failed" ? "danger" : "secondary"} onClick={() => setNext(s)}>{labelOf(s)}</Button>)}</div>
              )}
              {!closed && <Button variant="ghost" size="sm" onClick={() => setResched(true)}>Reschedule</Button>}
            </div>
          </Card>
          {o.method === "home" && !closed && (
            <Card><CardHeader title="Collection staff" subtitle={data.staff ? `Assigned: ${data.staff.name}` : "Not assigned"} />
              <div className="flex gap-2 p-5"><Select aria-label="Staff member" value={staffId} onChange={(e) => setStaffId(e.target.value)}><option value="">Select staff…</option>{staff.data?.filter((s) => s.status === "active").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
                <Button disabled={!staffId} onClick={() => patch({ action: "assign", staffId }, "Staff assigned").catch(() => undefined)}>Assign</Button></div></Card>
          )}
          <Card><CardHeader title="Patient" /><div className="space-y-1 p-5 text-sm"><p className="font-medium">{data.patient.name}</p><p>{data.patient.email}</p><p>{o.contactPhone}</p>
            {o.addressSnapshot && <p className="text-slate-600">{o.addressSnapshot.line1}, {o.addressSnapshot.city} {o.addressSnapshot.pincode}</p>}{o.instructions && <p className="text-slate-600">“{o.instructions}”</p>}</div></Card>
          <Card><CardHeader title="Internal notes" subtitle="Never visible to the patient" /><div className="space-y-2 p-5">
            <Textarea aria-label="Internal notes" value={notes ?? o.adminNotes ?? ""} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
            <Button size="sm" disabled={notes === null} onClick={() => patch({ action: "notes", adminNotes: notes }, "Notes saved").then(() => setNotes(null)).catch(() => undefined)}>Save notes</Button></div></Card>
        </div>
        <div className="space-y-6 lg:col-span-2">
          <Card><CardHeader title="Tests & amount" action={<span className="text-sm text-slate-500">{PAYMENT_METHOD_LABELS[o.paymentMethod]} · <StatusBadge status={o.paymentStatus} /></span>} /><div className="py-2"><QuoteView items={data.items.map((i) => ({ ...i, notes: null }))} subtotal={o.subtotal} collectionCharge={o.collectionCharge} discount={o.discount} total={o.total} /></div></Card>
          <Card><CardHeader title="Report" subtitle={o.reportReady ? "A report is uploaded." : "No report uploaded."} />
            <div className="flex flex-wrap items-center gap-3 p-5">
              <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png" className="sr-only" aria-label="Report file" onChange={async (e) => {
                const f = e.target.files?.[0]; if (!f) return; const form = new FormData(); form.set("file", f); setUpl(0);
                try { const r = await uploadForm(`/admin/orders/${id}/report`, form, setUpl); toast.success(r.message); reload(); } catch (ex) { toast.error(ex instanceof Error ? ex.message : "Upload failed"); } finally { setUpl(null); if (fileRef.current) fileRef.current.value = ""; }
              }} />
              <Button variant="secondary" loading={upl !== null} onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" />{upl !== null ? `Uploading ${upl}%` : o.reportReady ? "Replace report" : "Upload report"}</Button>
              {o.reportReady && <a href={`/api/v1/orders/${id}/report`} target="_blank" rel="noopener noreferrer" className="text-sm text-brand-700 hover:underline">View report</a>}
            </div></Card>
          <Card><CardHeader title="Status history" /><div className="p-5"><OrderTimeline status={o.status} method={o.method} history={data.history} /></div></Card>
        </div>
      </div>
      <ConfirmDialog open={!!next} onClose={() => setNext(null)} title={`Change status to “${next ? labelOf(next) : ""}”?`} askReason={needsReason} danger={needsReason} confirmLabel="Update" message={needsReason ? undefined : "The patient will be notified."} onConfirm={async (remarks) => { await patch({ action: "status", to: next, remarks: remarks || undefined }, "Status updated"); }} />
      <Modal open={resched} onClose={() => setResched(false)} title="Reschedule booking">
        <SlotPicker date={rs.date} slotId={rs.slotId} onChange={(date, slotId) => setRs({ date, slotId })} />
        <div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={() => setResched(false)}>Close</Button><Button disabled={!rs.slotId} onClick={() => patch({ action: "reschedule", ...rs }, "Rescheduled").then(() => setResched(false)).catch(() => undefined)}>Confirm</Button></div>
      </Modal>
    </div>
  );
}
