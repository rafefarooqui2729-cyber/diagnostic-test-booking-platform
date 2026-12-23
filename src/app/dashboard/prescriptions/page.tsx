"use client";
import Link from "next/link";
import { FileText } from "lucide-react";
import { useState } from "react";
import { Button, Card, EmptyState, ErrorState, Input, PageHeader, Pagination, Select, StatusBadge, Table, TableSkeleton, Td } from "@/components/ui";
import { fmtDate, qs, useApi, useDebounced } from "@/lib/client";
import { PRESCRIPTION_STATUSES, labelOf } from "@/lib/constants";

interface Rx { id: string; reference: string; status: string; createdAt: string; fileName: string }
export default function Page() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, meta, loading, error, reload } = useApi<Rx[]>(`/prescriptions${qs({ q: dq, status, page })}`);
  return (
    <>
      <PageHeader title="My prescriptions" action={<Link href="/dashboard/upload"><Button variant="accent">Upload prescription</Button></Link>} />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-3">
          <Input aria-label="Search by reference" placeholder="Search reference (RX-…)" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          <Select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All statuses</option>{PRESCRIPTION_STATUSES.map((s) => <option key={s} value={s}>{labelOf(s)}</option>)}
          </Select>
        </div>
        {loading && !data ? <TableSkeleton /> : error ? <ErrorState message={error.message} retry={reload} /> : !data?.length ? <EmptyState icon={<FileText className="h-6 w-6" />} title="No prescriptions found" text="Upload a prescription to receive a quotation." /> : (
          <Table head={["Reference", "File", "Submitted", "Status", ""]}>
            {data.map((r) => <tr key={r.id}><Td className="font-medium">{r.reference}</Td><Td className="max-w-[14rem] truncate text-slate-600">{r.fileName}</Td><Td>{fmtDate(r.createdAt)}</Td><Td><StatusBadge status={r.status} /></Td><Td><Link href={`/dashboard/prescriptions/${r.id}`} className="font-medium text-brand-700 hover:underline">View</Link></Td></tr>)}
          </Table>
        )}
        <Pagination meta={meta} onPage={setPage} />
      </Card>
    </>
  );
}
