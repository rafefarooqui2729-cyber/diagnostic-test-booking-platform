"use client";
import { useState } from "react";
import { ApiClientError } from "@/lib/client";
import { Button, Input, Select, Textarea, Field } from "./ui";

export interface FieldDef {
  name: string;
  label: string;
  type?: "text" | "number" | "textarea" | "select" | "checkbox" | "password" | "email" | "time" | "multiselect" | "date";
  options?: { value: string; label: string }[];
  required?: boolean;
  hint?: string;
  placeholder?: string;
  maxLength?: number;
  full?: boolean;
}
type Values = Record<string, unknown>;

/** Config-driven form: loading state, server-side field errors, cancel action. */
export function FieldsForm({ fields, initial = {}, submitLabel = "Save", onSubmit, onCancel }: {
  fields: FieldDef[]; initial?: Values; submitLabel?: string; onSubmit: (v: Values) => Promise<void>; onCancel?: () => void;
}) {
  const [v, setV] = useState<Values>(() => {
    const o: Values = {};
    for (const f of fields) o[f.name] = initial[f.name] ?? (f.type === "checkbox" ? false : f.type === "multiselect" ? [] : "");
    return o;
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiClientError | Error | null>(null);
  const set = (k: string, val: unknown) => setV((p) => ({ ...p, [k]: val }));
  const fe = (n: string) => (err instanceof ApiClientError ? err.fieldError(n) : undefined);

  return (
    <form
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true); setErr(null);
        try {
          const out: Values = { ...v };
          for (const f of fields) if (f.type === "number" && out[f.name] !== "") out[f.name] = Number(out[f.name]);
          await onSubmit(out);
        } catch (ex) { setErr(ex instanceof Error ? ex : new Error("Failed")); } finally { setBusy(false); }
      }}
      className="grid gap-4 sm:grid-cols-2"
    >
      {fields.map((f) => {
        const cls = f.full || f.type === "textarea" || f.type === "multiselect" ? "sm:col-span-2" : "";
        const common = { label: f.label, error: fe(f.name), hint: f.hint };
        return (
          <div key={f.name} className={cls}>
            {f.type === "textarea" ? (
              <Textarea {...common} value={String(v[f.name] ?? "")} maxLength={f.maxLength} placeholder={f.placeholder} onChange={(e) => set(f.name, e.target.value)} />
            ) : f.type === "select" ? (
              <Select {...common} value={String(v[f.name] ?? "")} onChange={(e) => set(f.name, e.target.value)}>
                {!f.required && <option value="">—</option>}
                {f.required && !v[f.name] && <option value="">Select…</option>}
                {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            ) : f.type === "checkbox" ? (
              <label className="mt-6 flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-teal-600" checked={Boolean(v[f.name])} onChange={(e) => set(f.name, e.target.checked)} />
                {f.label}
              </label>
            ) : f.type === "multiselect" ? (
              <Field label={f.label} error={fe(f.name)} hint={f.hint}>
                <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-300 p-2">
                  {f.options?.map((o) => {
                    const arr = (v[f.name] as string[]) ?? [];
                    return (
                      <label key={o.value} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                        <input type="checkbox" checked={arr.includes(o.value)} onChange={(e) => set(f.name, e.target.checked ? [...arr, o.value] : arr.filter((x) => x !== o.value))} />
                        {o.label}
                      </label>
                    );
                  })}
                </div>
              </Field>
            ) : (
              <Input {...common} type={f.type ?? "text"} value={String(v[f.name] ?? "")} maxLength={f.maxLength} placeholder={f.placeholder} onChange={(e) => set(f.name, e.target.value)} />
            )}
          </div>
        );
      })}
      {err && <p role="alert" className="sm:col-span-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err.message}</p>}
      <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
        {onCancel && <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>}
        <Button type="submit" loading={busy}>{submitLabel}</Button>
      </div>
    </form>
  );
}
