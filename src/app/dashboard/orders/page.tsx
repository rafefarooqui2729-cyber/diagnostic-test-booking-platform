"use client";
import { ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, Card, EmptyState, ErrorState, Input, PageHeader, Pagination, Select, StatusBadge, Table, TableSkeleton, Td } from "@/components/ui";
import { fmtDate, qs, useApi, useDebounced } from "@/lib/client";
import { ORDER_STATUSES, labelOf, rupees } from "@/lib/constants";

interface O { id: string; reference: string; status: string; method: string; collectionDate: string; slotStart: string; slotEnd: string; total: number; paymentStatus: string }
export default function Page() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, meta, loading, error, reload } = useApi<O[]>(`/orders${qs({ q: dq, status, page })}`);
  return (
    <>
      <PageHeader title="My orders" action={<Link href="/dashboard/upload"><Button variant="accent">New booking</Button></Link>} />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-3">
          <Input aria-label="Search order reference" placeholder="Search order reference (DX-…)" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          <Select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{ORDER_STATUSES.map((s) => <option key={s} value={s}>{labelOf(s)}</option>)}</Select>
        </div>
        {loading && !data ? <TableSkeleton /> : error ? <ErrorState message={error.message} retry={reload} /> : !data?.length ? <EmptyState icon={<ShoppingBag className="h-6 w-6" />} title="No orders found" text="Orders you place appear here." /> : (
          <Table head={["Reference", "Collection", "Method", "Status", "Payment", "Total", ""]}>
            {data.map((o) => <tr key={o.id}><Td className="font-medium">{o.reference}</Td><Td>{fmtDate(o.collectionDate)}<span className="block text-xs text-slate-500">{o.slotStart}–{o.slotEnd}</span></Td><Td>{o.method === "home" ? "Home" : "Lab visit"}</Td><Td><StatusBadge status={o.status} /></Td><Td><StatusBadge status={o.paymentStatus} /></Td><Td>{rupees(o.total)}</Td><Td><Link href={`/dashboard/orders/${o.id}`} className="font-medium text-brand-700 hover:underline">Track</Link></Td></tr>)}
          </Table>
        )}
        <Pagination meta={meta} onPage={setPage} />
      </Card>
    </>
  );
}
