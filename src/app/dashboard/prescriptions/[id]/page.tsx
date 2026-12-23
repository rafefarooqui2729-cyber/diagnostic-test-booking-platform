"use client";
import { Download, ExternalLink } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { toast } from "sonner";
import { FieldsForm } from "@/components/forms";
import { QuoteView, type QItem } from "@/components/quote-view";
import { Button, Card, CardHeader, ConfirmDialog, ErrorState, PageHeader, Skeleton, StatusBadge } from "@/components/ui";
import { api, fmtBytes, fmtDateTime, useApi } from "@/lib/client";

interface Detail {
  prescription: { id: string; reference: string; status: string; createdAt: string; fileName: string; fileMime: string; fileSize: number; notes: string | null; rejectionReason: string | null; clarificationNote: string | null; patientResponse: string | null; requestedTests: { name: string; code: string; quantity: number }[] };
  quote: { id: string; reference: string; status: string; subtotal: number; collectionCharge: number; discount: number; total: number; labComments: string | null; version: number } | null;
  quoteItems: QItem[];
  order: { id: string; reference: string } | null;
}

export default function PrescriptionDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, loading, error, reload } = useApi<Detail>(`/prescriptions/${id}`);
  const [dlg, setDlg] = useState<"accept" | "reject" | "cancel" | null>(null);
  if (loading && !data) return <Skeleton className="h-96" />;
  if (error || !data) return <ErrorState message={error?.message ?? "Not found"} retry={reload} />;
  const { prescription: rx, quote, quoteItems, order } = data;
  const fileUrl = `/api/v1/prescriptions/${id}/file`;
  const canCancel = ["submitted", "under_review", "requires_clarification", "quote_ready"].includes(rx.status);

  return (
    <div className="space-y-6">
      <PageHeader title={`Prescription ${rx.reference}`} subtitle={`Submitted ${fmtDateTime(rx.createdAt)}`} action={<StatusBadge status={rx.status} />} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Document" subtitle={`${rx.fileName} · ${fmtBytes(rx.fileSize)}`} action={<div className="flex gap-2"><a href={fileUrl} target="_blank" rel="noopener noreferrer"><Button variant="secondary" size="sm"><ExternalLink className="h-4 w-4" />Open</Button></a><a href={`${fileUrl}?download=1`}><Button variant="secondary" size="sm"><Download className="h-4 w-4" />Download</Button></a></div>} />
          <div className="p-5">
            {rx.fileMime === "application/pdf" ? (
              <iframe title="Prescription PDF" src={fileUrl} sandbox="" className="h-[30rem] w-full rounded-lg border border-slate-200" />
            ) : (
              // Authenticated private stream – not optimizable by next/image.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={fileUrl} alt="Uploaded prescription" className="max-h-[32rem] w-full rounded-lg border border-slate-200 object-contain" />
            )}
          </div>
        </Card>
        <div className="space-y-6">
          <Card className="p-5 text-sm">
            <h2 className="font-semibold">Details</h2>
            {rx.notes && <p className="mt-2 text-slate-600"><b>Your notes:</b> {rx.notes}</p>}
            {rx.requestedTests.length > 0 && <p className="mt-2 text-slate-600"><b>Tests from your list:</b> {rx.requestedTests.map((t) => t.name).join(", ")}</p>}
            {rx.status === "rejected" && <p className="mt-3 rounded-lg bg-red-50 p-3 text-red-800"><b>Not accepted:</b> {rx.rejectionReason}<br /><Link href="/dashboard/upload" className="underline">Upload a clearer copy</Link></p>}
            {rx.status === "requires_clarification" && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-amber-900"><b>The laboratory asks:</b> {rx.clarificationNote}</p>}
            {rx.patientResponse && rx.status !== "requires_clarification" && <p className="mt-2 text-slate-600"><b>Your reply:</b> {rx.patientResponse}</p>}
            {canCancel && <Button variant="ghost" size="sm" className="mt-3 text-red-600" onClick={() => setDlg("cancel")}>Cancel this request</Button>}
          </Card>
          {rx.status === "requires_clarification" && (
            <Card className="p-5"><h2 className="mb-3 font-semibold">Reply to the laboratory</h2>
              <FieldsForm submitLabel="Send reply" fields={[{ name: "message", label: "Your reply", type: "textarea", required: true }]} onSubmit={async (v) => { await api(`/prescriptions/${id}/respond`, { body: v }); toast.success("Reply sent"); reload(); }} />
            </Card>
          )}
        </div>
      </div>

      {quote && (
        <Card>
          <CardHeader title={`Quotation ${quote.reference}`} subtitle="Prices are confirmed by the laboratory for the tests listed from your prescription." action={<StatusBadge status={quote.status} />} />
          <QuoteView items={quoteItems} subtotal={quote.subtotal} collectionCharge={quote.collectionCharge} discount={quote.discount} total={quote.total} comments={quote.labComments} />
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 p-5">
            {quote.status === "sent" && rx.status === "quote_ready" && (<><Button variant="secondary" onClick={() => setDlg("reject")}>Decline quotation</Button><Button variant="accent" onClick={() => setDlg("accept")}>Accept quotation</Button></>)}
            {quote.status === "accepted" && !order && <Link href={`/dashboard/book/${quote.id}`}><Button variant="accent">Book collection</Button></Link>}
            {order && <Link href={`/dashboard/orders/${order.id}`}><Button>View order {order.reference}</Button></Link>}
          </div>
        </Card>
      )}

      <ConfirmDialog open={dlg === "accept"} onClose={() => setDlg(null)} title="Accept this quotation?" message="You'll then choose a collection date, time and payment method. You pay only the total shown." confirmLabel="Accept" onConfirm={async () => { await api(`/quotes/${quote!.id}/accept`, { body: {} }); toast.success("Quotation accepted"); reload(); }} />
      <ConfirmDialog open={dlg === "reject"} onClose={() => setDlg(null)} title="Decline this quotation?" askReason reasonLabel="Reason (optional but helpful)" danger confirmLabel="Decline" onConfirm={async (reason) => { await api(`/quotes/${quote!.id}/reject`, { body: { reason } }).catch((e) => { throw e; }); toast.success("Quotation declined"); reload(); }} />
      <ConfirmDialog open={dlg === "cancel"} onClose={() => setDlg(null)} title="Cancel this prescription request?" message="The laboratory will stop working on it." danger confirmLabel="Cancel request" onConfirm={async () => { await api(`/prescriptions/${id}/cancel`, { body: {} }); toast.success("Request cancelled"); reload(); }} />
    </div>
  );
}
