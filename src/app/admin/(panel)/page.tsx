"use client";
import { CalendarCheck, CheckCircle2, ClipboardList, IndianRupee, ShoppingBag, Users, XCircle, CalendarClock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardHeader, EmptyState, ErrorState, Input, PageHeader, Skeleton, StatCard, StatusBadge, Table, Td } from "@/components/ui";
import { fmtDate, qs, useApi } from "@/lib/client";
import { PAYMENT_METHOD_LABELS, labelOf, rupees, type PaymentMethod } from "@/lib/constants";

interface Stats {
  counts: { patients: number; orders: number; pending_reviews: number; confirmed: number; today: number; completed: number; cancelled: number; open_tickets: number };
  revenue: { collected: number; pending: number; refunded: number };
  revenueByMethod: { method: PaymentMethod; total: number }[];
  ordersPerDay: { day: string; orders: number }[];
  ordersByStatus: { status: string; count: number }[];
}
const COLORS = ["#185b99", "#0d9488", "#f59e0b", "#7c3aed", "#ef4444", "#64748b", "#22c55e"];

export default function AdminOverview() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const { data, error, reload } = useApi<Stats>(`/admin/stats${qs({ from, to })}`);
  const pending = useApi<{ id: string; reference: string; patientName: string; status: string; createdAt: string }[]>("/admin/prescriptions?status=submitted&limit=6");
  return (
    <div className="space-y-6">
      <PageHeader title="Overview" subtitle="Live figures from recorded orders and payments." action={
        <div className="flex items-end gap-2"><Input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} /><Input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} /></div>} />
      {error ? <ErrorState message={error.message} retry={reload} /> : !data ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Total patients" value={data.counts.patients} icon={<Users className="h-4 w-4" />} />
            <StatCard label="Orders (in range)" value={data.counts.orders} icon={<ShoppingBag className="h-4 w-4" />} />
            <StatCard label="Pending prescription reviews" value={data.counts.pending_reviews} icon={<ClipboardList className="h-4 w-4" />} />
            <StatCard label="Confirmed bookings" value={data.counts.confirmed} icon={<CalendarCheck className="h-4 w-4" />} />
            <StatCard label="Today's collections" value={data.counts.today} icon={<CalendarClock className="h-4 w-4" />} />
            <StatCard label="Completed orders" value={data.counts.completed} icon={<CheckCircle2 className="h-4 w-4" />} />
            <StatCard label="Cancelled orders" value={data.counts.cancelled} icon={<XCircle className="h-4 w-4" />} />
            <StatCard label="Revenue collected" value={rupees(data.revenue.collected)} icon={<IndianRupee className="h-4 w-4" />} hint={`Pending ${rupees(data.revenue.pending)} · Refunded ${rupees(data.revenue.refunded)}`} />
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2"><CardHeader title="Orders – last 14 days" />
              <div className="h-64 p-4"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.ordersPerDay}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="day" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={28} /><Tooltip /><Bar dataKey="orders" fill="#185b99" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
            <Card><CardHeader title="Orders by status" />
              {data.ordersByStatus.length === 0 ? <EmptyState title="No orders in range" /> : <div className="h-64 p-4"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={data.ordersByStatus.map((s) => ({ name: labelOf(s.status), value: s.count }))} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80}>{data.ordersByStatus.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div>}</Card>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card><CardHeader title="Revenue by payment method" subtitle="Net of refunds, from paid transactions" />
              {data.revenueByMethod.length === 0 ? <EmptyState title="No payments recorded in range" /> : <Table head={["Method", "Net collected"]}>{data.revenueByMethod.map((r) => <tr key={r.method}><Td>{PAYMENT_METHOD_LABELS[r.method]}</Td><Td>{rupees(r.total)}</Td></tr>)}</Table>}</Card>
            <Card><CardHeader title="Prescriptions awaiting review" action={<Link href="/admin/prescriptions" className="text-sm text-brand-700 hover:underline">Open queue</Link>} />
              {!pending.data ? <Skeleton className="m-5 h-20" /> : pending.data.length === 0 ? <EmptyState title="Queue is clear" text="No prescriptions waiting." /> : (
                <ul className="divide-y divide-slate-100">{pending.data.map((r) => <li key={r.id} className="flex items-center justify-between px-5 py-3 text-sm"><div><p className="font-medium">{r.reference}</p><p className="text-xs text-slate-500">{r.patientName} · {fmtDate(r.createdAt)}</p></div><Link href={`/admin/prescriptions/${r.id}`} className="font-medium text-brand-700 hover:underline">Review</Link></li>)}</ul>)}</Card>
          </div>
        </>
      )}
    </div>
  );
}
