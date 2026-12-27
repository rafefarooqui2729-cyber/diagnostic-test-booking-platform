"use client";
import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FieldsForm, type FieldDef } from "@/components/forms";
import { Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Modal, PageHeader, Skeleton, Table, Tabs, Td } from "@/components/ui";
import { api, useApi } from "@/lib/client";

interface Lab { name: string; tagline: string; phone: string; email: string; address: string; hours: string; homeCollectionCharge: number; privacyContact: string; complianceNote: string; claims: { title: string; text: string }[] }
interface Settings { lab: Lab; payments: { cash_on_collection: boolean; pay_at_lab: boolean; online: boolean } }
interface Slot { id: string; startTime: string; endTime: string; capacity: number; active: boolean }
interface Area { id: string; pincode: string; area: string; city: string; active: boolean }

function Profile({ s, reload }: { s: Settings; reload: () => void }) {
  const claims = [0, 1, 2, 3];
  const fields: FieldDef[] = [
    { name: "name", label: "Laboratory name", required: true }, { name: "phone", label: "Phone" }, { name: "email", label: "Support email", type: "email" }, { name: "hours", label: "Operating hours" },
    { name: "address", label: "Address", full: true }, { name: "tagline", label: "Tagline", full: true }, { name: "homeCollectionCharge", label: "Default home collection charge (₹)", type: "number" }, { name: "privacyContact", label: "Privacy contact" },
    { name: "complianceNote", label: "Compliance statement (shown in footer; leave empty unless verified)", type: "textarea" },
    ...claims.flatMap((i): FieldDef[] => [{ name: `c${i}t`, label: `Why choose us #${i + 1} – title` }, { name: `c${i}x`, label: `Why choose us #${i + 1} – text` }]),
  ];
  const initial: Record<string, unknown> = { ...s.lab };
  claims.forEach((i) => { initial[`c${i}t`] = s.lab.claims[i]?.title ?? ""; initial[`c${i}x`] = s.lab.claims[i]?.text ?? ""; });
  return <Card><CardHeader title="Laboratory profile" subtitle="Used across the public website, invoices and notifications. Claims must be factual." /><div className="p-5"><FieldsForm initial={initial} fields={fields} onSubmit={async (v) => {
    const cl = claims.map((i) => ({ title: String(v[`c${i}t`] ?? ""), text: String(v[`c${i}x`] ?? "") })).filter((c) => c.title && c.text);
    const lab = { name: v.name, tagline: v.tagline, phone: v.phone, email: v.email, address: v.address, hours: v.hours, homeCollectionCharge: v.homeCollectionCharge, privacyContact: v.privacyContact, complianceNote: v.complianceNote, claims: cl };
    await api("/admin/settings", { method: "PUT", body: { lab } }); toast.success("Profile saved"); reload();
  }} /></div></Card>;
}
function Payments({ s, reload }: { s: Settings; reload: () => void }) {
  const cfg = useApi<{ razorpayKeyId: string | null }>("/lab");
  return <Card><CardHeader title="Payment methods" subtitle={cfg.data?.razorpayKeyId ? "Razorpay credentials detected in the server environment." : "Razorpay is not configured on the server – online payment cannot be offered until credentials are set (see README)."} />
    <div className="p-5"><FieldsForm initial={{ ...s.payments }} fields={[{ name: "cash_on_collection", label: "Cash on collection", type: "checkbox" }, { name: "pay_at_lab", label: "Pay at laboratory", type: "checkbox" }, { name: "online", label: "Online payment (requires Razorpay credentials)", type: "checkbox" }]} onSubmit={async (v) => { await api("/admin/settings", { method: "PUT", body: { payments: v } }); toast.success("Payment methods saved"); reload(); }} /></div></Card>;
}
function Slots() {
  const { data, reload } = useApi<Slot[]>("/admin/slots");
  const [edit, setEdit] = useState<Slot | "new" | null>(null); const [del, setDel] = useState<Slot | null>(null);
  return <Card><CardHeader title="Collection slots" subtitle="Capacity is the number of bookings allowed per slot per day (home and lab combined)." action={<Button size="sm" onClick={() => setEdit("new")}>Add slot</Button>} />
    {!data ? <Skeleton className="m-5 h-20" /> : data.length === 0 ? <EmptyState title="No slots" /> : <Table head={["Time", "Capacity", "Status", ""]}>{data.map((s) => <tr key={s.id}><Td className="font-medium">{s.startTime}–{s.endTime}</Td><Td>{s.capacity}</Td><Td>{s.active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Disabled</Badge>}</Td><Td><div className="flex gap-1"><Button size="sm" variant="ghost" aria-label="Edit slot" onClick={() => setEdit(s)}><Pencil className="h-4 w-4" /></Button><Button size="sm" variant="ghost" aria-label="Delete slot" onClick={() => setDel(s)}><Trash2 className="h-4 w-4 text-red-600" /></Button></div></Td></tr>)}</Table>}
    <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add slot" : "Edit slot"}>{edit && <FieldsForm initial={edit === "new" ? { startTime: "09:00", endTime: "11:00", capacity: 5, active: true } : { ...edit }} fields={[{ name: "startTime", label: "Start (HH:MM)", type: "time", required: true }, { name: "endTime", label: "End (HH:MM)", type: "time", required: true }, { name: "capacity", label: "Capacity", type: "number", required: true }, { name: "active", label: "Active", type: "checkbox" }]} onCancel={() => setEdit(null)}
      onSubmit={async (v) => { if (edit === "new") await api("/admin/slots", { body: v }); else await api(`/admin/slots/${edit.id}`, { method: "PATCH", body: v }); toast.success("Slot saved"); setEdit(null); reload(); }} />}</Modal>
    <ConfirmDialog open={!!del} onClose={() => setDel(null)} danger title="Delete this slot?" message="Slots that already have bookings are disabled instead." confirmLabel="Delete" onConfirm={async () => { const r = await api(`/admin/slots/${del!.id}`, { method: "DELETE" }); toast.success(r.message); reload(); }} /></Card>;
}
function Areas() {
  const { data, reload } = useApi<Area[]>("/admin/service-areas");
  const [edit, setEdit] = useState<Area | "new" | null>(null); const [del, setDel] = useState<Area | null>(null);
  return <Card><CardHeader title="Serviceable areas" subtitle="Home collection is only bookable for active pincodes." action={<Button size="sm" onClick={() => setEdit("new")}>Add pincode</Button>} />
    {!data ? <Skeleton className="m-5 h-20" /> : data.length === 0 ? <EmptyState title="No service areas" /> : <Table head={["Pincode", "Area", "City", "Status", ""]}>{data.map((a) => <tr key={a.id}><Td className="font-medium">{a.pincode}</Td><Td>{a.area}</Td><Td>{a.city}</Td><Td>{a.active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Disabled</Badge>}</Td><Td><div className="flex gap-1"><Button size="sm" variant="ghost" aria-label="Edit area" onClick={() => setEdit(a)}><Pencil className="h-4 w-4" /></Button><Button size="sm" variant="ghost" aria-label="Delete area" onClick={() => setDel(a)}><Trash2 className="h-4 w-4 text-red-600" /></Button></div></Td></tr>)}</Table>}
    <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add service area" : "Edit service area"}>{edit && <FieldsForm initial={edit === "new" ? { active: true } : { ...edit }} fields={[{ name: "pincode", label: "Pincode", required: true, maxLength: 6 }, { name: "area", label: "Area", required: true }, { name: "city", label: "City", required: true }, { name: "active", label: "Active", type: "checkbox" }]} onCancel={() => setEdit(null)}
      onSubmit={async (v) => { if (edit === "new") await api("/admin/service-areas", { body: v }); else await api(`/admin/service-areas/${edit.id}`, { method: "PATCH", body: v }); toast.success("Area saved"); setEdit(null); reload(); }} />}</Modal>
    <ConfirmDialog open={!!del} onClose={() => setDel(null)} danger title={`Remove ${del?.pincode}?`} confirmLabel="Remove" onConfirm={async () => { await api(`/admin/service-areas/${del!.id}`, { method: "DELETE" }); toast.success("Area removed"); reload(); }} /></Card>;
}
export default function Page() {
  const [tab, setTab] = useState<"profile" | "payments" | "slots" | "areas">("profile");
  const { data, reload } = useApi<Settings>("/admin/settings");
  return (
    <>
      <PageHeader title="Settings" subtitle="Laboratory profile, payment methods, collection slots and service areas." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "profile", label: "Lab profile" }, { id: "payments", label: "Payment methods" }, { id: "slots", label: "Collection slots" }, { id: "areas", label: "Service areas" }]} />
      {tab === "profile" && (data ? <Profile key={JSON.stringify(data.lab).length} s={data} reload={reload} /> : <Skeleton className="h-96" />)}
      {tab === "payments" && (data ? <Payments s={data} reload={reload} /> : <Skeleton className="h-40" />)}
      {tab === "slots" && <Slots />}
      {tab === "areas" && <Areas />}
    </>
  );
}
