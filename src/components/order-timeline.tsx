"use client";
import { AlertTriangle, Check, XCircle } from "lucide-react";
import { labelOf, type OrderStatus } from "@/lib/constants";
import { fmtDateTime } from "@/lib/client";
import { cx } from "./ui";

interface H { id: string; toStatus: OrderStatus; remarks: string | null; createdAt: string; byName?: string | null }
const FLOW: OrderStatus[] = ["pending_confirmation", "confirmed", "staff_assigned", "staff_on_the_way", "sample_collected", "processing", "report_ready", "completed"];

export function OrderTimeline({ status, method, history }: { status: OrderStatus; method: "home" | "lab"; history: H[] }) {
  const steps = method === "lab" ? FLOW.filter((s) => !["staff_assigned", "staff_on_the_way"].includes(s)) : FLOW;
  const eff = status === "collection_scheduled" ? "staff_assigned" : status;
  const idx = steps.indexOf(eff);
  const reached = (s: OrderStatus) => history.find((h) => h.toStatus === s);
  const cancelled = status === "cancelled";
  return (
    <div>
      {cancelled && <p className="mb-4 flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700"><XCircle className="h-4 w-4" />This booking was cancelled.</p>}
      {status === "collection_failed" && <p className="mb-4 flex items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle className="h-4 w-4" />Collection could not be completed. The laboratory will contact you to reschedule.</p>}
      <ol className="relative space-y-5" aria-label="Order progress">
        {steps.map((s, i) => {
          const done = !cancelled && (i < idx || (i === idx && ["completed"].includes(status)) || (!!reached(s) && i <= idx));
          const current = !cancelled && i === idx && status !== "completed";
          const ev = reached(s);
          return (
            <li key={s} className="flex gap-3" aria-current={current ? "step" : undefined}>
              <div className="flex flex-col items-center">
                <span className={cx("flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ring-4", done ? "bg-teal-600 text-white ring-teal-100" : current ? "bg-brand-800 text-white ring-brand-100" : "bg-slate-100 text-slate-400 ring-white")}>
                  {done ? <Check className="h-4 w-4" /> : i + 1}
                </span>
                {i < steps.length - 1 && <span className={cx("mt-1 w-0.5 flex-1", done ? "bg-teal-300" : "bg-slate-200")} style={{ minHeight: 20 }} />}
              </div>
              <div className="pb-1">
                <p className={cx("text-sm font-medium", done || current ? "text-slate-900" : "text-slate-400")}>{labelOf(s)}</p>
                {ev && <p className="text-xs text-slate-500">{fmtDateTime(ev.createdAt)}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <details className="mt-5 text-sm"><summary className="cursor-pointer font-medium text-slate-700">Full status history</summary>
        <ul className="mt-2 space-y-2 border-l-2 border-slate-200 pl-4">
          {history.map((h) => <li key={h.id}><span className="font-medium">{labelOf(h.toStatus)}</span> <span className="text-xs text-slate-500">· {fmtDateTime(h.createdAt)}{h.byName ? ` · ${h.byName}` : ""}</span>{h.remarks && <p className="text-slate-600">{h.remarks}</p>}</li>)}
        </ul>
      </details>
    </div>
  );
}
