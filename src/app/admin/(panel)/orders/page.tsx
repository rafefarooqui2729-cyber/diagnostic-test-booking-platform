"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, Card, EmptyState, ErrorState, Input, PageHeader, Pagination, Select, StatusBadge, Table, TableSkeleton, Td } from "@/components/ui";
import { fmtDate, qs, useApi, useDebounced } from "@/lib/client";
import { ORDER_STATUSES, PAYMENT_STATUSES, labelOf, rupees } from "@/lib/constants";

interface O { id: string; reference: string; status: string; method: string; collectionDate: string; slotStart: string; slotEnd: string; total: number; paymentStatus: string; patientName: string; staffId: string | null }
interface U { id: string; name: string }
function Content() {
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? ""); const [status, setStatus] = useState(""); const [pay, setPay] = useState(""); const [method, setMethod] = useState(""); const [staffId, setStaff] = useState("");
  const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const staff = useApi<U[]>("/admin/users?role=staff&limit=100");
  const { data, meta, loading, error, reload } = useApi<O[]>(`/admin/orders${qs({ q: dq, status, paymentStatus: pay, method, staffId, from, to, page })}`);
  const f = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  return (
    <>
      <PageHeader title="Orders & bookings" action={<a href="/api/v1/admin/export?type=orders"><Button variant="secondary">Export CSV</Button></a>} />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input aria-label="Search" placeholder="Order ref, patient name or email" value={q} onChange={(e) => f(setQ)(e.target.value)} />
          <Select aria-label="Status" value={status} onChange={(e) => f(setStatus)(e.target.value)}><option value="">All statuses</option>{ORDER_STATUSES.map((s) => <option key={s} value={s}>{labelOf(s)}</option>)}</Select>
          <Select aria-label="Payment status" value={pay} onChange={(e) => f(setPay)(e.target.value)}><option value="">Any payment status</option>{PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{labelOf(s)}</option>)}</Select>
          <Select aria-label="Assigned staff" value={staffId} onChange={(e) => f(setStaff)(e.target.value)}><option value="">Any staff</option>{staff.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Select aria-label="Method" value={method} onChange={(e) => f(setMethod)(e.target.value)}><option value="">Home & lab</option><option value="home">Home collection</option><option value="lab">Lab visit</option></Select>
          <Input aria-label="Collection from" type="date" value={from} onChange={(e) => f(setFrom)(e.target.value)} /><Input aria-label="Collection to" type="date" value={to} onChange={(e) => f(setTo)(e.target.value)} />
        </div>
        {loading && !data ? <TableSkeleton /> : error ? <ErrorState message={error.message} retry={reload} /> : !data?.length ? <EmptyState title="No orders match" /> : (
          <Table head={["Reference", "Patient", "Collection", "Status", "Payment", "Total", ""]}>
            {data.map((o) => <tr key={o.id}><Td className="font-medium">{o.reference}</Td><Td>{o.patientName}</Td><Td>{fmtDate(o.collectionDate)}<span className="block text-xs text-slate-500">{o.slotStart}–{o.slotEnd} · {o.method === "home" ? "Home" : "Lab"}</span></Td><Td><StatusBadge status={o.status} /></Td><Td><StatusBadge status={o.paymentStatus} /></Td><Td>{rupees(o.total)}</Td><Td><Link href={`/admin/orders/${o.id}`} className="font-medium text-brand-700 hover:underline">Manage</Link></Td></tr>)}
          </Table>
        )}
        <Pagination meta={meta} onPage={setPage} />
      </Card>
    </>
  );
}
export default function Page() { return <Suspense><Content /></Suspense>; }
