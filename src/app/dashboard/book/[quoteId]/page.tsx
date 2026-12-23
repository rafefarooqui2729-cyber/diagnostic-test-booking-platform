"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { toast } from "sonner";
import { QuoteView, type QItem } from "@/components/quote-view";
import { SlotPicker } from "@/components/slot-picker";
import { Button, Card, CardHeader, ErrorState, Input, PageHeader, Skeleton, Textarea, cx } from "@/components/ui";
import { api, ApiClientError, useApi } from "@/lib/client";
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, rupees } from "@/lib/constants";

interface Q { quote: { id: string; status: string; subtotal: number; collectionCharge: number; discount: number; total: number; labComments: string | null }; items: QItem[]; prescriptionReference: string }
interface Addr { id: string; label: string; line1: string; city: string; pincode: string }
interface Lab { payments: Record<string, boolean> }

export default function Book({ params }: { params: Promise<{ quoteId: string }> }) {
  const { quoteId } = use(params);
  const router = useRouter();
  const q = useApi<Q>(`/quotes/${quoteId}`);
  const addrs = useApi<Addr[]>("/addresses");
  const lab = useApi<Lab>("/lab");
  const [method, setMethod] = useState<"home" | "lab">("home");
  const [date, setDate] = useState("");
  const [slotId, setSlotId] = useState("");
  const [addressId, setAddressId] = useState("");
  const [phone, setPhone] = useState("");
  const [instructions, setInstructions] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiClientError | null>(null);

  if (q.loading && !q.data) return <Skeleton className="h-96" />;
  if (q.error || !q.data) return <ErrorState message={q.error?.message ?? "Quotation not found"} retry={q.reload} />;
  const { quote, items } = q.data;
  if (quote.status !== "accepted") return <ErrorState message="This quotation must be accepted before booking." />;
  const available = PAYMENT_METHODS.filter((m) => lab.data?.payments[m]);
  const pm = paymentMethod || available[0] || "";
  const charge = method === "home" ? quote.collectionCharge : 0;
  const total = quote.subtotal + charge - Math.min(quote.discount, quote.subtotal + charge);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await api<{ id: string }>("/orders", { body: { quoteId, method, date, slotId, addressId: method === "home" ? addressId || null : null, phone, instructions, paymentMethod: pm } });
      toast.success(r.message);
      router.push(`/dashboard/orders/${r.data.id}?confirmed=1`);
    } catch (ex) { setErr(ex instanceof ApiClientError ? ex : new ApiClientError("Booking failed", 0)); setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Book your collection" subtitle={`For prescription ${q.data.prescriptionReference}`} />
      <form onSubmit={submit} className="grid gap-6 lg:grid-cols-3" noValidate>
        <div className="space-y-6 lg:col-span-2">
          <Card><CardHeader title="1. Collection method" />
            <div className="grid gap-3 p-5 sm:grid-cols-2">
              {([["home", "Home sample collection", `Collection charge ${rupees(quote.collectionCharge)}`], ["lab", "Laboratory visit", "No collection charge"]] as const).map(([v, t, d]) => (
                <label key={v} className={cx("cursor-pointer rounded-xl border p-4", method === v ? "border-teal-600 bg-teal-50 ring-2 ring-teal-600/30" : "border-slate-300")}>
                  <input type="radio" name="method" className="sr-only" checked={method === v} onChange={() => setMethod(v)} /><p className="font-medium">{t}</p><p className="text-xs text-slate-600">{d}</p>
                </label>
              ))}
            </div>
          </Card>
          <Card><CardHeader title="2. Date & time" /><div className="p-5"><SlotPicker date={date} slotId={slotId} onChange={(d, s) => { setDate(d); setSlotId(s); }} />
            {(err?.fieldError("slotId") || err?.fieldError("date")) && <p role="alert" className="mt-2 text-sm text-red-600">{err.fieldError("slotId") ?? err.fieldError("date")}</p>}</div></Card>
          <Card><CardHeader title="3. Contact & address" />
            <div className="space-y-4 p-5">
              <Input label="Contact number" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} error={err?.fieldError("phone")} autoComplete="tel" />
              {method === "home" && (
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Collection address</label>
                  {addrs.data?.length === 0 && <p className="text-sm text-slate-600">You have no saved address. <Link href="/dashboard/addresses" className="text-brand-700 underline">Add one</Link>, then return here.</p>}
                  <div className="grid gap-2">{addrs.data?.map((a) => (
                    <label key={a.id} className={cx("flex cursor-pointer gap-3 rounded-lg border p-3 text-sm", addressId === a.id ? "border-teal-600 bg-teal-50" : "border-slate-300")}>
                      <input type="radio" name="addr" checked={addressId === a.id} onChange={() => setAddressId(a.id)} /><span><b>{a.label}</b> – {a.line1}, {a.city} {a.pincode}</span></label>))}</div>
                  {err?.fieldError("addressId") && <p role="alert" className="mt-1 text-sm text-red-600">{err.fieldError("addressId")}</p>}
                </div>
              )}
              <Textarea label="Instructions (optional)" maxLength={500} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
            </div>
          </Card>
          <Card><CardHeader title="4. Payment" />
            <div className="grid gap-2 p-5 sm:grid-cols-3">
              {available.map((m) => <label key={m} className={cx("cursor-pointer rounded-lg border p-3 text-sm", pm === m ? "border-teal-600 bg-teal-50" : "border-slate-300")}><input type="radio" name="pm" className="sr-only" checked={pm === m} onChange={() => setPaymentMethod(m)} />{PAYMENT_METHOD_LABELS[m]}</label>)}
              {lab.data && !available.length && <p className="text-sm text-red-600">No payment methods are currently available.</p>}
            </div>
            {pm === "online" && <p className="px-5 pb-4 text-xs text-slate-500">You&apos;ll pay securely online from your order page after booking.</p>}
          </Card>
        </div>
        <div className="space-y-4 lg:sticky lg:top-24 lg:h-fit">
          <Card><CardHeader title="Order summary" />
            <div className="py-2"><QuoteView items={items} subtotal={quote.subtotal} collectionCharge={charge} discount={Math.min(quote.discount, quote.subtotal + charge)} total={total} comments={quote.labComments} /></div></Card>
          {err && !err.errors.length && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err.message}</p>}
          {err && err.errors.length > 0 && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err.message}</p>}
          <Button type="submit" variant="accent" size="lg" className="w-full" loading={busy} disabled={!date || !slotId || !pm}>Confirm booking · {rupees(total)}</Button>
        </div>
      </form>
    </div>
  );
}
