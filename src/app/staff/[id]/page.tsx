"use client";
import { MapPin, Phone } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { toast } from "sonner";
import { Button, Card, CardHeader, ConfirmDialog, ErrorState, PageHeader, Skeleton, StatusBadge, Textarea } from "@/components/ui";
import { api, fmtDate, fmtDateTime, useApi } from "@/lib/client";
import { labelOf, rupees } from "@/lib/constants";

interface D {
  booking: { id: string; reference: string; status: string; collectionDate: string; contactPhone: string; address: Record<string, string> | null; instructions: string | null; patientName: string; paymentMethod: string; amountToCollect: number };
  slot: { startTime: string; endTime: string };
  items: { name: string; code: string | null; quantity: number; preparation: string | null }[];
  history: { id: string; toStatus: string; remarks: string | null; createdAt: string }[];
  allowedActions: string[];
}
const LABEL: Record<string, string> = { accept: "Accept assignment", on_the_way: "I'm on the way", arrived: "Arrived", collected: "Sample collected", failed: "Report failed collection" };
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, loading, error, reload } = useApi<D>(`/staff/bookings/${id}`);
  const [note, setNote] = useState("");
  const [fail, setFail] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  if (loading && !data) return <Skeleton className="h-96" />;
  if (error || !data) return <ErrorState message={error?.message ?? "Booking not found"} retry={reload} />;
  const { booking: b } = data;
  const run = async (action: string, remarks?: string) => {
    setBusy(action);
    try { await api(`/staff/bookings/${id}/status`, { body: { action, remarks } }); toast.success("Updated"); if (action === "note") setNote(""); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); throw e; } finally { setBusy(null); }
  };
  const addr = b.address;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/staff" className="text-sm text-brand-700 hover:underline">← My collections</Link>
      <PageHeader title={b.reference} subtitle={`${fmtDate(b.collectionDate)} · ${data.slot.startTime}–${data.slot.endTime}`} action={<StatusBadge status={b.status} />} />
      <Card><CardHeader title="Visit details" />
        <div className="space-y-3 p-5 text-sm">
          <p className="font-medium">{b.patientName}</p>
          <a href={`tel:${b.contactPhone}`} className="flex items-center gap-2 text-brand-700"><Phone className="h-4 w-4" />{b.contactPhone}</a>
          {addr && <p className="flex gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" /><span>{addr.line1}{addr.line2 ? `, ${addr.line2}` : ""}<br />{addr.area ? `${addr.area}, ` : ""}{addr.city} {addr.pincode}</span></p>}
          {b.instructions && <p className="rounded-lg bg-amber-50 p-3 text-amber-900"><b>Collection instructions:</b> {b.instructions}</p>}
          {b.amountToCollect > 0 && <p className="rounded-lg bg-brand-50 p-3 text-brand-900">Cash to collect: <b>{rupees(b.amountToCollect)}</b></p>}
        </div></Card>
      <Card><CardHeader title="Tests to collect for" />
        <ul className="divide-y divide-slate-100 text-sm">{data.items.map((i, k) => <li key={k} className="px-5 py-3"><p className="font-medium">{i.name} ×{i.quantity}</p>{i.code && <p className="text-xs text-slate-500">{i.code}</p>}{i.preparation && <p className="text-xs text-brand-700">Preparation: {i.preparation}</p>}</li>)}</ul></Card>
      <Card><CardHeader title="Update status" />
        <div className="space-y-4 p-5">
          {data.allowedActions.filter((a) => a !== "note").length === 0 ? <p className="text-sm text-slate-500">No further actions for this booking.</p> : (
            <div className="flex flex-wrap gap-2">{data.allowedActions.filter((a) => a !== "note").map((a) => (a === "failed" ? <Button key={a} variant="danger" onClick={() => setFail(true)}>{LABEL[a]}</Button> : <Button key={a} variant={a === "collected" ? "accent" : "primary"} loading={busy === a} disabled={!!busy} onClick={() => run(a).catch(() => undefined)}>{LABEL[a]}</Button>))}</div>
          )}
          {data.allowedActions.includes("note") && <div><Textarea label="Collection note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /><Button className="mt-2" variant="secondary" size="sm" loading={busy === "note"} disabled={!note.trim() || !!busy} onClick={() => run("note", note).catch(() => undefined)}>Add note</Button></div>}
        </div></Card>
      <Card><CardHeader title="Activity" /><ul className="divide-y divide-slate-100 text-sm">{data.history.map((h) => <li key={h.id} className="px-5 py-3"><span className="font-medium">{labelOf(h.toStatus)}</span> <span className="text-xs text-slate-500">· {fmtDateTime(h.createdAt)}</span>{h.remarks && <p className="text-slate-600">{h.remarks}</p>}</li>)}</ul></Card>
      <ConfirmDialog open={fail} onClose={() => setFail(false)} danger askReason reasonLabel="Why could the collection not be completed?" title="Report failed collection" confirmLabel="Report" onConfirm={async (r) => { await run("failed", r); }} />
    </div>
  );
}
