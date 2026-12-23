"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Input, cx } from "./ui";

interface Slot { id: string; startTime: string; endTime: string; remaining: number; bookable: boolean }
function localToday() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export function SlotPicker({ date, slotId, onChange }: { date: string; slotId: string; onChange: (date: string, slotId: string) => void }) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [err, setErr] = useState("");
  const [today] = useState(localToday);
  useEffect(() => {
    if (!date) return;
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSlots(null); setErr("");
    api<Slot[]>(`/slots?date=${date}`).then((r) => live && setSlots(r.data)).catch((e: Error) => live && setErr(e.message));
    return () => { live = false; };
  }, [date]);
  return (
    <div className="space-y-3">
      <Input label="Date" type="date" min={today} value={date} onChange={(e) => onChange(e.target.value, "")} />
      {date && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-slate-700">Time slot</legend>
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          {!slots && !err && <p className="text-sm text-slate-500">Loading slots…</p>}
          {slots?.length === 0 && <p className="text-sm text-slate-500">No slots configured.</p>}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {slots?.map((s) => (
              <button type="button" key={s.id} disabled={!s.bookable} aria-pressed={slotId === s.id} onClick={() => onChange(date, s.id)}
                className={cx("rounded-lg border px-3 py-2 text-left text-sm transition", slotId === s.id ? "border-teal-600 bg-teal-50 ring-2 ring-teal-600/30" : "border-slate-300 bg-white hover:border-brand-400", !s.bookable && "cursor-not-allowed bg-slate-50 text-slate-400 line-through hover:border-slate-300")}>
                <span className="font-medium">{s.startTime}–{s.endTime}</span>
                <span className="block text-xs no-underline">{s.bookable ? `${s.remaining} left` : s.remaining === 0 ? "Full" : "Unavailable"}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
