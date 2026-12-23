"use client";
import { useState } from "react";
import { toast } from "sonner";
import { FieldsForm } from "@/components/forms";
import { Button, Card, EmptyState, ErrorState, Input, Modal, PageHeader, Pagination, Select, StatusBadge, Table, TableSkeleton, Tabs, Td } from "@/components/ui";
import { api, fmtDate, qs, useApi, useDebounced } from "@/lib/client";
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUSES, labelOf, rupees, type PaymentMethod } from "@/lib/constants";

interface P { id: string; reference: string; orderId: string; orderRef: string; patient: string; method: PaymentMethod; status: string; amount: number; refundedAmount: number; paidAt: string | null; createdAt: string }
interface Inv { id: string; number: string; orderId: string; orderRef: string; patient: string; total: number; issuedAt: string; paymentStatus: string }

function Payments() {
  const [q, setQ] = useState(""); const [status, setStatus] = useState(""); const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, meta, loading, error, reload } = useApi<P[]>(`/admin/payments${qs({ q: dq, status, page })}`);
  const [refund, setRefund] = useState<P | null>(null);
  const act = async (id: string, action: string) => { try { const r = await api(`/admin/payments/${id}`, { body: { action } }); toast.success(r.message); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } };
  return (
    <Card>
      <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-3">
        <Input aria-label="Search" placeholder="Payment/order ref or patient" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <Select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{labelOf(s)}</option>)}</Select>
        <a href="/api/v1/admin/export?type=payments" className="sm:justify-self-end"><Button variant="secondary">Export CSV</Button></a>
      </div>
      {loading && !data ? <TableSkeleton /> : error ? <ErrorState message={error.message} retry={reload} /> : !data?.length ? <EmptyState title="No payments" /> : (
        <Table head={["Payment", "Order", "Patient", "Method", "Amount", "Status", "Actions"]}>
          {data.map((p) => <tr key={p.id}><Td className="font-medium">{p.reference}<span className="block text-xs font-normal text-slate-500">{fmtDate(p.paidAt ?? p.createdAt)}</span></Td><Td>{p.orderRef}</Td><Td>{p.patient}</Td><Td>{PAYMENT_METHOD_LABELS[p.method]}</Td><Td>{rupees(p.amount)}{p.refundedAmount > 0 && <span className="block text-xs text-slate-500">Refunded {rupees(p.refundedAmount)}</span>}</Td><Td><StatusBadge status={p.status} /></Td>
            <Td><div className="flex flex-wrap gap-1">
              {p.method !== "online" && ["pending", "failed"].includes(p.status) && <Button size="sm" onClick={() => act(p.id, "mark_paid")}>Mark paid</Button>}
              {p.method !== "online" && p.status === "pending" && <Button size="sm" variant="ghost" onClick={() => act(p.id, "mark_failed")}>Mark failed</Button>}
              {["paid", "partially_refunded", "refund_initiated"].includes(p.status) && p.amount > p.refundedAmount && <Button size="sm" variant="secondary" onClick={() => setRefund(p)}>Refund</Button>}
            </div></Td></tr>)}
        </Table>
      )}
      <Pagination meta={meta} onPage={setPage} />
      <Modal open={!!refund} onClose={() => setRefund(null)} title={`Refund ${refund?.reference}`}>
        {refund && <FieldsForm submitLabel="Record refund" initial={{ amount: refund.amount - refund.refundedAmount }} fields={[{ name: "amount", label: `Amount (max ₹${refund.amount - refund.refundedAmount})`, type: "number", required: true }, { name: "reason", label: "Reason", type: "textarea", required: true }]} onCancel={() => setRefund(null)}
          onSubmit={async (v) => { const r = await api(`/admin/payments/${refund.id}`, { body: { action: "refund", ...v } }); toast.success(r.message); setRefund(null); reload(); }} />}
      </Modal>
    </Card>
  );
}
function Invoices() {
  const [page, setPage] = useState(1);
  const { data, meta, loading } = useApi<Inv[]>(`/admin/invoices?page=${page}`);
  return (
    <Card>
      {loading && !data ? <TableSkeleton /> : !data?.length ? <EmptyState title="No invoices yet" text="Invoices are generated when an order is paid or when it is first viewed." /> : (
        <Table head={["Invoice", "Order", "Patient", "Total", "Payment", "Issued", ""]}>
          {data.map((i) => <tr key={i.id}><Td className="font-medium">{i.number}</Td><Td>{i.orderRef}</Td><Td>{i.patient}</Td><Td>{rupees(i.total)}</Td><Td><StatusBadge status={i.paymentStatus} /></Td><Td>{fmtDate(i.issuedAt)}</Td><Td><a className="text-brand-700 hover:underline" target="_blank" rel="noopener noreferrer" href={`/api/v1/orders/${i.orderId}/invoice`}>Open</a></Td></tr>)}
        </Table>
      )}
      <Pagination meta={meta} onPage={setPage} />
    </Card>
  );
}
export default function Page() {
  const [tab, setTab] = useState<"payments" | "invoices">("payments");
  return (<><PageHeader title="Payments & invoices" subtitle="Online payments are confirmed only by server-side verification or signed provider webhooks." /><Tabs value={tab} onChange={setTab} tabs={[{ id: "payments", label: "Payments" }, { id: "invoices", label: "Invoices" }]} />{tab === "payments" ? <Payments /> : <Invoices />}</>);
}
