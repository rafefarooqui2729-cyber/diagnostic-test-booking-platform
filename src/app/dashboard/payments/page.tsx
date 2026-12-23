"use client";
import { CreditCard } from "lucide-react";
import Link from "next/link";
import { Card, EmptyState, PageHeader, Skeleton, StatusBadge, Table, Td } from "@/components/ui";
import { fmtDate, useApi } from "@/lib/client";
import { PAYMENT_METHOD_LABELS, rupees, type PaymentMethod } from "@/lib/constants";

interface P { id: string; reference: string; orderId: string; orderRef: string; method: PaymentMethod; status: string; amount: number; refundedAmount: number; paidAt: string | null; createdAt: string }
export default function Page() {
  const { data } = useApi<P[]>("/payments");
  return (
    <>
      <PageHeader title="Payments & invoices" subtitle="Payment status for each booking." />
      <Card>
        {!data ? <Skeleton className="m-5 h-24" /> : data.length === 0 ? <EmptyState icon={<CreditCard className="h-6 w-6" />} title="No payments yet" text="Payments appear here once you book." /> : (
          <Table head={["Reference", "Order", "Method", "Amount", "Status", "Date", "Invoice"]}>
            {data.map((p) => (
              <tr key={p.id}><Td className="font-medium">{p.reference}</Td><Td><Link href={`/dashboard/orders/${p.orderId}`} className="text-brand-700 hover:underline">{p.orderRef}</Link></Td><Td>{PAYMENT_METHOD_LABELS[p.method]}</Td>
                <Td>{rupees(p.amount)}{p.refundedAmount > 0 && <span className="block text-xs text-slate-500">Refunded {rupees(p.refundedAmount)}</span>}</Td><Td><StatusBadge status={p.status} /></Td><Td>{fmtDate(p.paidAt ?? p.createdAt)}</Td>
                <Td><a href={`/api/v1/orders/${p.orderId}/invoice`} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">View</a></Td></tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
