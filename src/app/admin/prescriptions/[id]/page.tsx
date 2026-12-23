"use client";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { use, useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, CardHeader, ConfirmDialog, ErrorState, Input, PageHeader, Skeleton, StatusBadge, Textarea } from "@/components/ui";
import { api, ApiClientError, fmtDateTime, useApi, useDebounced } from "@/lib/client";
import { rupees } from "@/lib/constants";

interface Item { testId: string | null; name: string; code: string; quantity: number; unitPrice: number; notes: string; preparation: string }
interface Quote { id: string; reference: string; status: string; version: number; subtotal: number; collectionCharge: number; discount: number; total: number; labComments: string | null; internalNotes: string | null; items: { testId: string | null; name: string; code: string | null; quantity: number; unitPrice: number; notes: string | null; preparation: string | null }[] }
interface D {
  prescription: { id: string; reference: string; status: string; createdAt: string; fileName: string; fileMime: string; notes: string | null; internalNotes: string | null; clarificationNote: string | null; patientResponse: string | null; rejectionReason: string | null; requestedTests: { name: string; code: string; quantity: number }[] };
  patient: { name: string; email: string; phone: string | null };
  address: { line1: string; line2: string | null; city: string; state: string; pincode: string } | null;
  quotes: Quote[];
}
interface Cat { id: string; code: string; name: string; price: number; active: boolean; available: boolean; categoryName: string }

function QuoteBuilder({ d, defaultCharge, onDone }: { d: D; defaultCharge: number; onDone: () => void }) {
  const last = d.quotes.find((q) => q.status !== "superseded") ?? d.quotes[0];
  const [items, setItems] = useState<Item[]>(last ? last.items.map((i) => ({ testId: i.testId, name: i.name, code: i.code ?? "", quantity: i.quantity, unitPrice: i.unitPrice, notes: i.notes ?? "", preparation: i.preparation ?? "" })) : []);
  const [charge, setCharge] = useState(last?.collectionCharge ?? defaultCharge);
  const [discount, setDiscount] = useState(last?.discount ?? 0);
  const [comments, setComments] = useState(last?.labComments ?? "");
  const [internal, setInternal] = useState(last?.internalNotes ?? "");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<"draft" | "send" | null>(null);
  const [err, setErr] = useState<ApiClientError | null>(null);
  const [confirm, setConfirm] = useState(false);
  const dq = useDebounced(search);
  const results = useApi<Cat[]>(dq.length >= 2 ? `/admin/tests?q=${encodeURIComponent(dq)}&limit=6` : null);
  const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  const total = subtotal + charge - discount;
  const upd = (i: number, p: Partial<Item>) => setItems((a) => a.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const submit = async (send: boolean) => {
    setBusy(send ? "send" : "draft"); setErr(null);
    try {
      const r = await api(`/admin/prescriptions/${d.prescription.id}/quote`, { body: { items: items.map((i) => ({ ...i, testId: i.testId || null })), collectionCharge: charge, discount, labComments: comments, internalNotes: internal, send } });
      toast.success(r.message); onDone();
    } catch (e) { setErr(e instanceof ApiClientError ? e : null); toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(null); }
  };
  return (
    <Card>
      <CardHeader title="Quotation builder" subtitle="Identify the tests written on the prescription and map them to the catalogue. Prices are set by you." />
      <div className="space-y-5 p-5">
        {d.prescription.requestedTests.length > 0 && <p className="text-sm text-slate-600">Patient listed (for reference only – verify against the prescription): {d.prescription.requestedTests.map((t) => <button type="button" key={t.code} onClick={() => setSearch(t.code)} className="mr-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-700 hover:bg-brand-100">{t.name} ×{t.quantity}</button>)}</p>}
        <div>
          <Input label="Search catalogue (name or code)" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Type at least 2 characters" />
          {results.data && dq.length >= 2 && (
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {results.data.length === 0 && <li className="p-3 text-sm text-slate-500">No catalogue match – add a custom item below.</li>}
              {results.data.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 p-3 text-sm"><span>{t.name} <span className="text-xs text-slate-500">{t.code} · {t.categoryName}{(!t.active || !t.available) && " · disabled"}</span></span>
                  <Button type="button" size="sm" variant="secondary" disabled={!t.active || !t.available} onClick={() => { setItems((a) => [...a, { testId: t.id, name: t.name, code: t.code, quantity: 1, unitPrice: t.price, notes: "", preparation: "" }]); setSearch(""); }}><Plus className="h-4 w-4" />{rupees(t.price)}</Button></li>
              ))}
            </ul>
          )}
          <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => setItems((a) => [...a, { testId: null, name: "", code: "", quantity: 1, unitPrice: 0, notes: "", preparation: "" }])}><Plus className="h-4 w-4" />Add custom item</Button>
        </div>
        {items.length === 0 ? <p className="rounded-lg bg-slate-50 p-4 text-center text-sm text-slate-500">No tests added yet.</p> : (
          <div className="space-y-3">
            {items.map((it, i) => (
              <div key={i} className="rounded-xl border border-slate-200 p-3">
                <div className="grid gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-5"><Input aria-label="Test name" placeholder="Test name" value={it.name} onChange={(e) => upd(i, { name: e.target.value })} readOnly={!!it.testId} error={err?.fieldError(`items.${i}.name`)} /></div>
                  <div className="sm:col-span-2"><Input aria-label="Code" placeholder="Code" value={it.code} onChange={(e) => upd(i, { code: e.target.value })} readOnly={!!it.testId} /></div>
                  <div className="sm:col-span-2"><Input aria-label="Quantity" type="number" min={1} value={it.quantity} onChange={(e) => upd(i, { quantity: Math.max(1, Number(e.target.value) || 1) })} /></div>
                  <div className="sm:col-span-2"><Input aria-label="Unit price" type="number" min={0} value={it.unitPrice} onChange={(e) => upd(i, { unitPrice: Math.max(0, Number(e.target.value) || 0) })} /></div>
                  <div className="flex items-center justify-end sm:col-span-1"><Button type="button" variant="ghost" size="sm" aria-label="Remove item" onClick={() => setItems((a) => a.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4 text-red-600" /></Button></div>
                  <div className="sm:col-span-6"><Input aria-label="Notes" placeholder="Notes (optional)" value={it.notes} onChange={(e) => upd(i, { notes: e.target.value })} /></div>
                  <div className="sm:col-span-6"><Input aria-label="Preparation instructions" placeholder="Preparation (only if officially provided)" value={it.preparation} onChange={(e) => upd(i, { preparation: e.target.value })} /></div>
                </div>
                {!it.testId && <p className="mt-1 text-xs text-amber-700">Custom item – not in the catalogue.</p>}
              </div>
            ))}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Home collection charge (₹)" type="number" min={0} value={charge} onChange={(e) => setCharge(Math.max(0, Number(e.target.value) || 0))} hint="Waived automatically if the patient picks a lab visit." />
          <Input label="Discount (₹)" type="number" min={0} value={discount} onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))} error={err?.fieldError("discount")} />
        </div>
        <Textarea label="Comments for the patient" value={comments} onChange={(e) => setComments(e.target.value)} maxLength={1500} />
        <Textarea label="Internal notes (never shown to the patient)" value={internal} onChange={(e) => setInternal(e.target.value)} maxLength={1500} />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-sm text-slate-600">Subtotal {rupees(subtotal)} + charge {rupees(charge)} − discount {rupees(discount)} = <b className="text-lg text-slate-900">{rupees(total)}</b></p>
          <div className="flex gap-2"><Button variant="secondary" loading={busy === "draft"} disabled={!items.length || !!busy} onClick={() => submit(false)}>Save draft</Button><Button variant="accent" disabled={!items.length || total < 0 || !!busy} onClick={() => setConfirm(true)}>Send quotation</Button></div>
        </div>
        {err && !err.errors.length && <p role="alert" className="text-sm text-red-600">{err.message}</p>}
      </div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title="Send quotation to the patient?" message={<>The patient will be notified of a quotation totalling <b>{rupees(total)}</b>. Any earlier open quotation is superseded.</>} confirmLabel="Send" onConfirm={() => submit(true)} />
    </Card>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, loading, error, reload } = useApi<D>(`/prescriptions/${id}`);
  const lab = useApi<{ lab: { homeCollectionCharge: number } }>("/lab");
  const [dlg, setDlg] = useState<"clarify" | "reject" | null>(null);
  if (loading && !data) return <Skeleton className="h-96" />;
  if (error || !data) return <ErrorState message={error?.message ?? "Not found"} retry={reload} />;
  const rx = data.prescription;
  const url = `/api/v1/prescriptions/${id}/file`;
  const canReview = ["submitted", "under_review", "requires_clarification", "quote_ready"].includes(rx.status);
  const act = (action: string, note?: string) => api(`/admin/prescriptions/${id}/review`, { body: { action, note } });
  return (
    <div className="space-y-6">
      <PageHeader title={`Prescription ${rx.reference}`} subtitle={`Submitted ${fmtDateTime(rx.createdAt)}`} action={<StatusBadge status={rx.status} />} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Uploaded document" subtitle="Access is logged." action={<a href={url} target="_blank" rel="noopener noreferrer"><Button size="sm" variant="secondary"><ExternalLink className="h-4 w-4" />Open</Button></a>} />
          <div className="p-4">
            {rx.fileMime === "application/pdf" ? (
              <iframe title="Prescription" src={url} sandbox="" className="h-[32rem] w-full rounded-lg border" />
            ) : (
              // Authenticated private stream – not optimizable by next/image.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt="Prescription" className="max-h-[34rem] w-full rounded-lg border object-contain" />
            )}
          </div></Card>
        <div className="space-y-6">
          <Card className="p-5 text-sm"><h2 className="font-semibold">Patient</h2>
            <p className="mt-2">{data.patient.name}<br />{data.patient.email}<br />{data.patient.phone ?? "No phone"}</p>
            {data.address && <p className="mt-2 text-slate-600">Preferred address: {data.address.line1}, {data.address.city} {data.address.pincode}</p>}
            {rx.notes && <p className="mt-2"><b>Patient notes:</b> {rx.notes}</p>}
            {rx.patientResponse && <p className="mt-2 rounded-lg bg-brand-50 p-2"><b>Patient reply:</b> {rx.patientResponse}</p>}
            {rx.clarificationNote && <p className="mt-2 text-amber-800"><b>Clarification asked:</b> {rx.clarificationNote}</p>}
            {rx.rejectionReason && <p className="mt-2 text-red-700"><b>Rejected:</b> {rx.rejectionReason}</p>}
          </Card>
          {canReview ? (
            <Card className="p-5"><h2 className="font-semibold">Review actions</h2>
              <p className="mt-1 text-xs text-slate-500">Read the prescription and identify the tests manually. No automatic interpretation is performed.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {rx.status === "submitted" && <Button onClick={async () => { try { await act("start_review"); toast.success("Marked as under review"); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>Accept for review</Button>}
                <Button variant="secondary" onClick={() => setDlg("clarify")}>Request clarification</Button>
                <Button variant="danger" onClick={() => setDlg("reject")}>Reject</Button>
              </div>
            </Card>
          ) : <Card className="p-5 text-sm text-slate-600">This prescription is <Badge>{rx.status.replace(/_/g, " ")}</Badge> – no further review actions.</Card>}
          {data.quotes.length > 0 && (
            <Card><CardHeader title="Quotation history" />
              <ul className="divide-y divide-slate-100 text-sm">{data.quotes.map((q) => <li key={q.id} className="flex items-center justify-between px-5 py-3"><span>{q.reference} · v{q.version} · {rupees(q.total)}</span><StatusBadge status={q.status} /></li>)}</ul></Card>
          )}
        </div>
      </div>
      {canReview && <QuoteBuilder key={data.quotes[0]?.id ?? "new"} d={data} defaultCharge={lab.data?.lab.homeCollectionCharge ?? 0} onDone={reload} />}
      <ConfirmDialog open={dlg === "clarify"} onClose={() => setDlg(null)} title="Request clarification" askReason reasonLabel="What do you need from the patient?" confirmLabel="Send request" onConfirm={async (n) => { await act("request_clarification", n); toast.success("Clarification requested"); reload(); }} />
      <ConfirmDialog open={dlg === "reject"} onClose={() => setDlg(null)} title="Reject this prescription" askReason reasonLabel="Reason shown to the patient" danger confirmLabel="Reject" onConfirm={async (n) => { await act("reject", n); toast.success("Prescription rejected"); reload(); }} />
    </div>
  );
}
