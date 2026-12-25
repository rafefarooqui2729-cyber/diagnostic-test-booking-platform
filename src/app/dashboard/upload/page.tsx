"use client";
import { FileText, ImageIcon, UploadCloud, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button, Card, CardHeader, PageHeader, Select, Textarea } from "@/components/ui";
import { ApiClientError, fmtBytes, uploadForm, useApi } from "@/lib/client";

interface Addr { id: string; label: string; line1: string; city: string; pincode: string }
interface CartItem { testId: string; name: string; code: string; quantity: number }
const MAX_MB = 5;

export default function UploadPage() {
  const router = useRouter();
  const addresses = useApi<Addr[]>("/addresses");
  const cart = useApi<CartItem[]>("/cart");
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [addressId, setAddressId] = useState("");
  const [notes, setNotes] = useState("");
  const [includeCart, setIncludeCart] = useState(true);
  const [consent, setConsent] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string>("");
  const busy = progress !== null;

  const pick = (f: File | undefined) => {
    setError("");
    if (!f) return;
    if (f.size === 0) return setError("The selected file is empty.");
    const ok = /\.(jpe?g|png|pdf)$/i.test(f.name);
    if (!ok) return setError("Please choose a JPG, JPEG, PNG or PDF file.");
    if (f.size > MAX_MB * 1024 * 1024) return setError(`File is too large. Maximum size is ${MAX_MB} MB.`);
    setFile(f);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!file) return setError("Select your prescription file.");
    if (!consent || !privacy) return setError("Please confirm both consent statements.");
    setError(""); setProgress(0);
    const form = new FormData();
    form.set("file", file);
    if (addressId) form.set("addressId", addressId);
    if (notes) form.set("notes", notes);
    form.set("consent", String(consent));
    form.set("privacy", String(privacy));
    if (includeCart && cart.data?.length) form.set("tests", JSON.stringify(cart.data.map((c) => ({ testId: c.testId, quantity: c.quantity }))));
    try {
      const r = await uploadForm<{ id: string; reference: string }>("/prescriptions", form, setProgress);
      toast.success(`Prescription ${r.data.reference} submitted`);
      router.push(`/dashboard/prescriptions/${r.data.id}`);
    } catch (ex) {
      setProgress(null);
      setError(ex instanceof ApiClientError ? ex.message : "Upload failed");
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Upload prescription" subtitle="Our team will review it and send you a quotation. This is not a medical consultation." />
      <form onSubmit={submit} className="space-y-6" noValidate>
        <Card>
          <CardHeader title="1. Prescription file" />
          <div className="p-5">
            {!file ? (
              <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }} className="flex flex-col items-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center">
                <UploadCloud className="h-9 w-9 text-teal-600" />
                <p className="mt-2 text-sm font-medium">Drag & drop, or choose a file</p>
                <p className="text-xs text-slate-500">JPG, JPEG, PNG or PDF · up to {MAX_MB} MB · make sure all text is clearly readable</p>
                <Button type="button" variant="secondary" className="mt-4" onClick={() => inputRef.current?.click()}>Choose file</Button>
                <input ref={inputRef} type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" className="sr-only" aria-label="Prescription file" onChange={(e) => pick(e.target.files?.[0])} />
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-4">
                {file.type.startsWith("image") ? <ImageIcon className="h-8 w-8 text-brand-600" /> : <FileText className="h-8 w-8 text-brand-600" />}
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{file.name}</p><p className="text-xs text-slate-500">{fmtBytes(file.size)}</p></div>
                {!busy && <button type="button" onClick={() => setFile(null)} aria-label="Remove file" className="rounded-md p-1 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>}
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="2. Service address & notes" />
          <div className="space-y-4 p-5">
            <Select label="Preferred service address (optional)" value={addressId} onChange={(e) => setAddressId(e.target.value)} hint="You can also choose it later while booking.">
              <option value="">Select later</option>
              {addresses.data?.map((a) => <option key={a.id} value={a.id}>{a.label} – {a.line1}, {a.city} {a.pincode}</option>)}
            </Select>
            {addresses.data?.length === 0 && <p className="text-xs text-slate-500">No saved addresses. <Link href="/dashboard/addresses" className="text-brand-700 underline">Add an address</Link></p>}
            <Textarea label="Notes for the laboratory (optional)" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
            {cart.data && cart.data.length > 0 && (
              <label className="flex items-start gap-2 rounded-lg bg-brand-50 p-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={includeCart} onChange={(e) => setIncludeCart(e.target.checked)} />
                <span>Include the {cart.data.length} test(s) from my test list as a reference: <span className="text-slate-600">{cart.data.map((c) => c.name).join(", ")}. The laboratory confirms tests from your prescription.</span></span></label>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="3. Consent" />
          <div className="space-y-3 p-5 text-sm">
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>I confirm that I am uploading a doctor&apos;s prescription for the purpose of booking diagnostic tests.</span></label>
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} /><span>I have read the <Link href="/privacy" target="_blank" className="text-brand-700 underline">Privacy Policy</Link> and consent to the laboratory processing this prescription to prepare my quotation and booking.</span></label>
          </div>
        </Card>

        {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {busy && <div role="progressbar" aria-valuenow={progress ?? 0} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-2 bg-teal-600 transition-all" style={{ width: `${progress}%` }} /></div>}
        <div className="flex justify-end gap-2">
          <Link href="/dashboard"><Button type="button" variant="secondary" disabled={busy}>Cancel</Button></Link>
          <Button type="submit" variant="accent" loading={busy} size="lg">{busy ? `Uploading ${progress}%` : "Submit prescription"}</Button>
        </div>
      </form>
    </div>
  );
}
