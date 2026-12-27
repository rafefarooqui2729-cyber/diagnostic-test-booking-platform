"use client";
import { useState } from "react";
import { toast } from "sonner";
import { FieldsForm } from "@/components/forms";
import { Card, EmptyState, ErrorState, Input, Modal, PageHeader, Pagination, Select, StatusBadge, Table, TableSkeleton, Td, Button } from "@/components/ui";
import { api, fmtDateTime, qs, useApi, useDebounced } from "@/lib/client";
import { TICKET_STATUSES, labelOf } from "@/lib/constants";

interface T { id: string; reference: string; subject: string; message: string; status: string; response: string | null; createdAt: string; name: string; email: string }
export default function Page() {
  const [q, setQ] = useState(""); const [status, setStatus] = useState(""); const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, meta, loading, error, reload } = useApi<T[]>(`/admin/support${qs({ q: dq, status, page })}`);
  const [open, setOpen] = useState<T | null>(null);
  return (
    <>
      <PageHeader title="Support requests" />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-3"><Input aria-label="Search" placeholder="Reference or subject" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          <Select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{TICKET_STATUSES.map((s) => <option key={s} value={s}>{labelOf(s)}</option>)}</Select></div>
        {loading && !data ? <TableSkeleton /> : error ? <ErrorState message={error.message} retry={reload} /> : !data?.length ? <EmptyState title="No support requests" /> : (
          <Table head={["Reference", "From", "Subject", "Status", "Received", ""]}>
            {data.map((t) => <tr key={t.id}><Td className="font-medium">{t.reference}</Td><Td>{t.name}<span className="block text-xs text-slate-500">{t.email}</span></Td><Td className="max-w-xs truncate">{t.subject}</Td><Td><StatusBadge status={t.status} /></Td><Td>{fmtDateTime(t.createdAt)}</Td><Td><Button size="sm" variant="secondary" onClick={() => setOpen(t)}>Open</Button></Td></tr>)}
          </Table>
        )}
        <Pagination meta={meta} onPage={setPage} />
      </Card>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.subject ?? ""} size="lg">
        {open && <div className="space-y-4"><p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{open.message}</p>
          <FieldsForm initial={{ status: open.status, response: open.response ?? "" }} submitLabel="Save" fields={[{ name: "status", label: "Status", type: "select", required: true, options: TICKET_STATUSES.map((s) => ({ value: s, label: labelOf(s) })) }, { name: "response", label: "Reply to patient", type: "textarea", full: true }]} onCancel={() => setOpen(null)}
            onSubmit={async (v) => { await api(`/admin/support/${open.id}`, { method: "PATCH", body: { status: v.status, response: v.response || undefined } }); toast.success("Ticket updated"); setOpen(null); reload(); }} /></div>}
      </Modal>
    </>
  );
}
