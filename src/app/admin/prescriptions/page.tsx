"use client";
import Link from "next/link";
import { useState } from "react";
import { Badge, Card, EmptyState, ErrorState, Input, PageHeader, Pagination, Select, StatusBadge, Table, TableSkeleton, Td } from "@/components/ui";
import { fmtDateTime, qs, useApi, useDebounced } from "@/lib/client";
import { PRESCRIPTION_STATUSES, labelOf } from "@/lib/constants";

interface R { id: string; reference: string; status: string; createdAt: string; patientName: string; patientEmail: string; isDemoFile: boolean }
export default function Page() {
  const [q, setQ] = useState(""); const [status, setStatus] = useState(""); const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, meta, loading, error, reload } = useApi<R[]>(`/admin/prescriptions${qs({ q: dq, status, from, to, page })}`);
  const f = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  return (
    <>
      <PageHeader title="Prescription reviews" subtitle="Review uploaded prescriptions, map tests and send quotations." />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input aria-label="Search" placeholder="Search reference, patient name or email" value={q} onChange={(e) => f(setQ)(e.target.value)} />
          <Select aria-label="Status" value={status} onChange={(e) => f(setStatus)(e.target.value)}><option value="">All statuses</option>{PRESCRIPTION_STATUSES.map((s) => <option key={s} value={s}>{labelOf(s)}</option>)}</Select>
          <Input aria-label="From date" type="date" value={from} onChange={(e) => f(setFrom)(e.target.value)} /><Input aria-label="To date" type="date" value={to} onChange={(e) => f(setTo)(e.target.value)} />
        </div>
        {loading && !data ? <TableSkeleton /> : error ? <ErrorState message={error.message} retry={reload} /> : !data?.length ? <EmptyState title="No prescriptions match" /> : (
          <Table head={["Reference", "Patient", "Submitted", "Status", ""]}>
            {data.map((r) => <tr key={r.id}><Td className="font-medium">{r.reference} {r.isDemoFile && <Badge tone="slate">Demo</Badge>}</Td><Td>{r.patientName}<span className="block text-xs text-slate-500">{r.patientEmail}</span></Td><Td>{fmtDateTime(r.createdAt)}</Td><Td><StatusBadge status={r.status} /></Td><Td><Link href={`/admin/prescriptions/${r.id}`} className="font-medium text-brand-700 hover:underline">Open</Link></Td></tr>)}
          </Table>
        )}
        <Pagination meta={meta} onPage={setPage} />
      </Card>
    </>
  );
}
