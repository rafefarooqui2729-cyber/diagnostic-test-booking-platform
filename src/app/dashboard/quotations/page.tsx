"use client";
import Link from "next/link";
import { Receipt } from "lucide-react";
import { Card, CardHeader, EmptyState, PageHeader, Skeleton, StatusBadge } from "@/components/ui";
import { fmtDate, useApi } from "@/lib/client";

interface Rx { id: string; reference: string; status: string; createdAt: string }
function Group({ title, status, empty }: { title: string; status: string; empty: string }) {
  const { data } = useApi<Rx[]>(`/prescriptions?status=${status}&limit=50`);
  return (
    <Card><CardHeader title={title} />
      {!data ? <Skeleton className="m-5 h-16" /> : data.length === 0 ? <p className="p-5 text-sm text-slate-500">{empty}</p> : (
        <ul className="divide-y divide-slate-100">{data.map((r) => <li key={r.id} className="flex items-center justify-between px-5 py-3 text-sm"><div><p className="font-medium">{r.reference}</p><p className="text-xs text-slate-500">{fmtDate(r.createdAt)}</p></div><div className="flex items-center gap-3"><StatusBadge status={r.status} /><Link href={`/dashboard/prescriptions/${r.id}`} className="font-medium text-brand-700 hover:underline">Open</Link></div></li>)}</ul>
      )}
    </Card>
  );
}
export default function Page() {
  const all = useApi<Rx[]>("/prescriptions?limit=1");
  return (
    <div className="space-y-6">
      <PageHeader title="My quotations" subtitle="Quotations the laboratory has prepared from your prescriptions." />
      {all.data?.length === 0 && <Card><EmptyState icon={<Receipt className="h-6 w-6" />} title="No quotations yet" text="Upload a prescription and you'll receive a quotation here." /></Card>}
      <Group title="Awaiting your response" status="quote_ready" empty="Nothing waiting for you." />
      <Group title="Accepted – ready to book" status="patient_accepted" empty="No accepted quotations waiting to be booked." />
      <Group title="Converted to orders" status="converted_to_order" empty="No booked quotations yet." />
      <Group title="Declined" status="patient_declined" empty="None." />
    </div>
  );
}
