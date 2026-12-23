"use client";
import { MapPin, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FieldsForm, type FieldDef } from "@/components/forms";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Modal, PageHeader, Skeleton } from "@/components/ui";
import { api, useApi } from "@/lib/client";

interface Addr { id: string; label: string; line1: string; line2: string | null; city: string; state: string; pincode: string; isDefault: boolean }
const fields: FieldDef[] = [
  { name: "label", label: "Label (Home, Office…)", required: true }, { name: "pincode", label: "Pincode", maxLength: 6, required: true },
  { name: "line1", label: "Address line 1", full: true, required: true }, { name: "line2", label: "Address line 2 (optional)", full: true },
  { name: "city", label: "City", required: true }, { name: "state", label: "State", required: true }, { name: "isDefault", label: "Make this my default address", type: "checkbox" },
];
export default function Page() {
  const { data, reload } = useApi<Addr[]>("/addresses");
  const [edit, setEdit] = useState<Addr | "new" | null>(null);
  const [del, setDel] = useState<Addr | null>(null);
  return (
    <>
      <PageHeader title="My addresses" subtitle="Used for home sample collection." action={<Button onClick={() => setEdit("new")}>Add address</Button>} />
      {!data ? <Skeleton className="h-32" /> : data.length === 0 ? <Card><EmptyState icon={<MapPin className="h-6 w-6" />} title="No saved addresses" text="Add an address to book home collection." action={<Button onClick={() => setEdit("new")}>Add address</Button>} /></Card> : (
        <div className="grid gap-4 sm:grid-cols-2">
          {data.map((a) => (
            <Card key={a.id} className="p-5">
              <div className="flex items-start justify-between"><p className="font-semibold">{a.label}</p>{a.isDefault && <Badge tone="teal">Default</Badge>}</div>
              <p className="mt-2 text-sm text-slate-600">{a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}, {a.state} {a.pincode}</p>
              <div className="mt-4 flex gap-2"><Button size="sm" variant="secondary" onClick={() => setEdit(a)}><Pencil className="h-4 w-4" />Edit</Button><Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDel(a)}><Trash2 className="h-4 w-4" />Delete</Button></div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add address" : "Edit address"}>
        {edit && <FieldsForm fields={fields} initial={edit === "new" ? { label: "Home" } : { ...edit }} onCancel={() => setEdit(null)} onSubmit={async (v) => {
          if (edit === "new") await api("/addresses", { body: v }); else await api(`/addresses/${edit.id}`, { method: "PATCH", body: v });
          toast.success("Address saved"); setEdit(null); reload();
        }} />}
      </Modal>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title="Delete this address?" message="Existing bookings keep their original address." danger confirmLabel="Delete" onConfirm={async () => { await api(`/addresses/${del!.id}`, { method: "DELETE" }); toast.success("Address removed"); reload(); }} />
    </>
  );
}
