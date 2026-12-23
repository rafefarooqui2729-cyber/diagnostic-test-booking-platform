"use client";
import { ShoppingCart, Trash2 } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Button, Card, EmptyState, PageHeader, Skeleton, Table, Td } from "@/components/ui";
import { api, useApi } from "@/lib/client";
import { rupees } from "@/lib/constants";

interface Item { testId: string; code: string; name: string; price: number; quantity: number; category: string }
export default function Page() {
  const { data, reload } = useApi<Item[]>("/cart");
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } };
  const total = data?.reduce((s, i) => s + i.price * i.quantity, 0) ?? 0;
  return (
    <>
      <PageHeader title="My test list" subtitle="A reference list of tests you're interested in. The final tests and prices are confirmed by the laboratory from your prescription." action={<Link href="/tests"><Button variant="secondary">Browse tests</Button></Link>} />
      <Card>
        {!data ? <Skeleton className="m-5 h-24" /> : data.length === 0 ? <EmptyState icon={<ShoppingCart className="h-6 w-6" />} title="Your list is empty" text="Add tests from the catalogue to attach them to your prescription upload." action={<Link href="/tests"><Button>Browse tests</Button></Link>} /> : (
          <>
            <Table head={["Test", "Category", "Price", "Qty", ""]}>
              {data.map((i) => (
                <tr key={i.testId}><Td><Link href={`/tests/${i.code}`} className="font-medium text-brand-700 hover:underline">{i.name}</Link></Td><Td>{i.category}</Td><Td>{rupees(i.price)}</Td>
                  <Td><input aria-label={`Quantity for ${i.name}`} type="number" min={1} max={10} value={i.quantity} onChange={(e) => act(() => api("/cart", { method: "PATCH", body: { testId: i.testId, quantity: Number(e.target.value) || 1 } }))} className="h-9 w-16 rounded-lg border border-slate-300 px-2 text-sm" /></Td>
                  <Td><Button variant="ghost" size="sm" aria-label={`Remove ${i.name}`} onClick={() => act(() => api(`/cart?testId=${i.testId}`, { method: "DELETE" }))}><Trash2 className="h-4 w-4" /></Button></Td></tr>
              ))}
            </Table>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-5"><p className="text-sm text-slate-600">Indicative total: <b>{rupees(total)}</b> (final quotation set by the laboratory)</p><Link href="/dashboard/upload"><Button variant="accent">Upload prescription with these tests</Button></Link></div>
          </>
        )}
      </Card>
    </>
  );
}
