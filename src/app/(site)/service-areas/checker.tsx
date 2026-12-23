"use client";
import { useState } from "react";
import { Button, Card, Input } from "@/components/ui";
import { api } from "@/lib/client";

export function PincodeChecker() {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <Card className="p-5">
      <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={async (e) => {
        e.preventDefault();
        if (!/^\d{6}$/.test(pin)) return setResult({ ok: false, text: "Enter a 6-digit pincode." });
        setBusy(true);
        try {
          const r = await api<{ area: string; city: string }[]>(`/service-areas?pincode=${pin}`);
          setResult(r.data.length ? { ok: true, text: `Home collection is available in ${r.data[0].area}, ${r.data[0].city}.` } : { ok: false, text: "Home collection isn't available for this pincode yet. You can still visit the laboratory." });
        } catch (ex) { setResult({ ok: false, text: ex instanceof Error ? ex.message : "Could not check" }); } finally { setBusy(false); }
      }}>
        <div className="flex-1"><Input label="Check your pincode" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder="560034" /></div>
        <Button type="submit" loading={busy}>Check</Button>
      </form>
      {result && <p role="status" className={`mt-3 text-sm font-medium ${result.ok ? "text-emerald-700" : "text-amber-700"}`}>{result.text}</p>}
    </Card>
  );
}
