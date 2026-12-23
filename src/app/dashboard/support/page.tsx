"use client";
import { toast } from "sonner";
import { useState } from "react";
import { FieldsForm } from "@/components/forms";
import { Card, CardHeader, PageHeader, Skeleton, StatusBadge } from "@/components/ui";
import { api, fmtDateTime, useApi } from "@/lib/client";

interface T { id: string; reference: string; subject: string; message: string; status: string; response: string | null; createdAt: string }
export default function Page() {
  const { data, reload } = useApi<T[]>("/support");
  const [k, setK] = useState(0);
  return (
    <div className="space-y-6">
      <PageHeader title="Support" subtitle="Questions about a booking, payment or report? Contact the laboratory." />
      <Card><CardHeader title="New request" />
        <div className="p-5"><FieldsForm key={k} submitLabel="Send request" fields={[{ name: "subject", label: "Subject", full: true }, { name: "message", label: "How can we help?", type: "textarea", maxLength: 3000 }]}
          onSubmit={async (v) => { const r = await api("/support", { body: v }); toast.success(r.message); setK(k + 1); reload(); }} /></div></Card>
      <Card><CardHeader title="Your requests" />
        {!data ? <Skeleton className="m-5 h-16" /> : data.length === 0 ? <p className="p-5 text-sm text-slate-500">No requests yet.</p> : (
          <ul className="divide-y divide-slate-100">{data.map((t) => (
            <li key={t.id} className="px-5 py-4"><div className="flex items-center justify-between"><p className="font-medium">{t.subject} <span className="text-xs text-slate-400">{t.reference}</span></p><StatusBadge status={t.status} /></div>
              <p className="mt-1 text-sm text-slate-600">{t.message}</p><p className="text-xs text-slate-400">{fmtDateTime(t.createdAt)}</p>
              {t.response && <p className="mt-2 rounded-lg bg-brand-50 p-3 text-sm text-brand-900"><b>Reply:</b> {t.response}</p>}</li>))}</ul>
        )}</Card>
    </div>
  );
}
