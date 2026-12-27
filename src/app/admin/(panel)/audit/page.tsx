"use client";
import { useState } from "react";
import { Badge, Card, EmptyState, ErrorState, Input, PageHeader, Pagination, Table, TableSkeleton, Td } from "@/components/ui";
import { fmtDateTime, qs, useApi, useDebounced } from "@/lib/client";
import { labelOf } from "@/lib/constants";

interface L { id: string; action: string; entity: string; entityId: string | null; actorName: string | null; actorRole: string | null; ip: string | null; createdAt: string; meta: Record<string, unknown> | null }
export default function Page() {
  const me = useApi<{ role: string }>("/auth/me");
  const [q, setQ] = useState(""); const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [sec, setSec] = useState(false); const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, meta, loading, error, reload } = useApi<L[]>(`/admin/audit${qs({ q: dq, from, to, security: sec || undefined, page })}`);
  const f = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  return (
    <>
      <PageHeader title={me.data?.role === "super_admin" ? "Audit & security events" : "Audit logs"} subtitle="Actions on prescriptions, quotes, bookings, prices and statuses are recorded." />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-4"><Input aria-label="Filter action" placeholder="Filter by action (e.g. order.status)" value={q} onChange={(e) => f(setQ)(e.target.value)} /><Input aria-label="From" type="date" value={from} onChange={(e) => f(setFrom)(e.target.value)} /><Input aria-label="To" type="date" value={to} onChange={(e) => f(setTo)(e.target.value)} />
          {me.data?.role === "super_admin" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sec} onChange={(e) => f(setSec)(e.target.checked)} className="h-4 w-4" />Security events only</label>}</div>
        {loading && !data ? <TableSkeleton rows={8} /> : error ? <ErrorState message={error.message} retry={reload} /> : !data?.length ? <EmptyState title="No events" /> : (
          <Table head={["Time", "Actor", "Action", "Entity", "Details", "IP"]}>
            {data.map((l) => <tr key={l.id}><Td className="whitespace-nowrap">{fmtDateTime(l.createdAt)}</Td><Td>{l.actorName ?? "System / anonymous"} {l.actorRole && <Badge>{labelOf(l.actorRole)}</Badge>}</Td><Td className="font-mono text-xs">{l.action}</Td><Td>{l.entity}</Td><Td className="max-w-xs truncate font-mono text-xs text-slate-500">{l.meta ? JSON.stringify(l.meta) : ""}</Td><Td className="text-xs text-slate-500">{l.ip}</Td></tr>)}
          </Table>
        )}
        <Pagination meta={meta} onPage={setPage} />
      </Card>
    </>
  );
}
