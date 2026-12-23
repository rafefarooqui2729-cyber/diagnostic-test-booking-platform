import { rupees } from "@/lib/constants";
import { Table, Td } from "./ui";

export interface QItem { id: string; name: string; code: string | null; quantity: number; unitPrice: number; notes?: string | null; preparation?: string | null }
export function QuoteView({ items, subtotal, collectionCharge, discount, total, comments }: { items: QItem[]; subtotal: number; collectionCharge: number; discount: number; total: number; comments?: string | null }) {
  return (
    <div>
      <Table head={["Test", "Qty", "Unit price", "Amount"]}>
        {items.map((i) => (
          <tr key={i.id}>
            <Td><p className="font-medium">{i.name}</p>{i.code && <p className="text-xs text-slate-500">{i.code}</p>}{i.notes && <p className="text-xs text-slate-500">{i.notes}</p>}{i.preparation && <p className="text-xs text-brand-700">Preparation: {i.preparation}</p>}</Td>
            <Td>{i.quantity}</Td><Td>{rupees(i.unitPrice)}</Td><Td>{rupees(i.quantity * i.unitPrice)}</Td>
          </tr>
        ))}
      </Table>
      <dl className="ml-auto mt-4 max-w-xs space-y-1 px-5 text-sm">
        <div className="flex justify-between"><dt className="text-slate-500">Subtotal</dt><dd>{rupees(subtotal)}</dd></div>
        <div className="flex justify-between"><dt className="text-slate-500">Home collection charge</dt><dd>{rupees(collectionCharge)}</dd></div>
        <div className="flex justify-between"><dt className="text-slate-500">Discount</dt><dd>−{rupees(discount)}</dd></div>
        <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold"><dt>Total</dt><dd>{rupees(total)}</dd></div>
      </dl>
      {comments && <p className="mx-5 mt-4 rounded-lg bg-brand-50 p-3 text-sm text-brand-900"><b>Laboratory comments:</b> {comments}</p>}
    </div>
  );
}
