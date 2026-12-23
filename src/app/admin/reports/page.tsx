"use client";
import { Download } from "lucide-react";
import { useState } from "react";
import { Button, Card, CardHeader, Input, PageHeader, Skeleton, Table, Td } from "@/components/ui";
import { qs, useApi } from "@/lib/client";
import { PAYMENT_METHOD_LABELS, labelOf, rupees, type PaymentMethod } from "@/lib/constants";

interface S { counts: { orders: number; completed: number; cancelled: number }; revenue: { collected: number; pending: number; refunded: number }; revenueByMethod: { method: PaymentMethod; total: number }[]; ordersByStatus: { status: string; count: number }[] }
export default function Page() {
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const me = useApi<{ role: string }>("/auth/me");
  const { data } = useApi<S>(`/admin/stats${qs({ from, to })}`);
  const exports = [["orders", "Orders"], ["payments", "Payments"], ["patients", "Patients"], ["tests", "Test catalogue"], ...(me.data?.role === "super_admin" ? [["audit", "Audit log"]] : [])];
  return (
    <div className="space-y-6">
      <PageHeader title="Reports" subtitle="Summaries are computed from recorded orders and payments." action={<div className="flex gap-2"><Input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} /><Input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} /></div>} />
      {!data ? <Skeleton className="h-40" /> : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card><CardHeader title="Revenue summary" /><Table head={["Metric", "Amount"]}><tr><Td>Collected (net of refunds)</Td><Td>{rupees(data.revenue.collected)}</Td></tr><tr><Td>Pending payments</Td><Td>{rupees(data.revenue.pending)}</Td></tr><tr><Td>Refunded</Td><Td>{rupees(data.revenue.refunded)}</Td></tr>
            {data.revenueByMethod.map((m) => <tr key={m.method}><Td className="text-slate-500">Collected via {PAYMENT_METHOD_LABELS[m.method]}</Td><Td>{rupees(m.total)}</Td></tr>)}</Table></Card>
          <Card><CardHeader title="Orders by status" /><Table head={["Status", "Orders"]}>{data.ordersByStatus.map((s) => <tr key={s.status}><Td>{labelOf(s.status)}</Td><Td>{s.count}</Td></tr>)}</Table></Card>
        </div>
      )}
      <Card><CardHeader title="CSV exports" subtitle="Exports are logged in the audit trail." />
        <div className="flex flex-wrap gap-3 p-5">{exports.map(([t, l]) => <a key={t} href={`/api/v1/admin/export?type=${t}`}><Button variant="secondary"><Download className="h-4 w-4" />{l}</Button></a>)}</div></Card>
    </div>
  );
}
