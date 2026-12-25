"use client";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useState } from "react";
import { FieldsForm } from "@/components/forms";
import { Button, Card, CardHeader, ConfirmDialog, Input, PageHeader, Skeleton } from "@/components/ui";
import { api, useApi } from "@/lib/client";

interface P { name: string; email: string; phone: string | null; dateOfBirth: string | null; gender: string | null; notifyEmail: boolean; emailVerified: boolean; emailDeliveryConfigured?: boolean; completion: number }
export default function Page() {
  const router = useRouter();
  const { data, reload } = useApi<P>("/profile");
  const [del, setDel] = useState(false);
  const [delPw, setDelPw] = useState("");
  if (!data) return <Skeleton className="h-96" />;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Profile" subtitle={`${data.email} · ${data.emailVerified ? "Email verified" : data.emailDeliveryConfigured ? "Email not verified" : "Email unverified (SMTP not configured)"} · ${data.completion}% complete`} />
      <Card><CardHeader title="Personal details" />
        <div className="p-5"><FieldsForm initial={{ ...data }} fields={[
          { name: "name", label: "Full name", required: true }, { name: "phone", label: "Phone", type: "text" },
          { name: "dateOfBirth", label: "Date of birth", type: "date" },
          { name: "gender", label: "Gender", type: "select", options: [{ value: "female", label: "Female" }, { value: "male", label: "Male" }, { value: "other", label: "Other" }, { value: "prefer_not_to_say", label: "Prefer not to say" }] },
          { name: "notifyEmail", label: "Send me email notifications (in-app notifications are always on)", type: "checkbox", full: true },
        ]} onSubmit={async (v) => { await api("/profile", { method: "PATCH", body: { name: v.name, phone: v.phone, dateOfBirth: v.dateOfBirth, gender: v.gender, notifyEmail: v.notifyEmail } }); toast.success("Profile updated"); reload(); }} /></div></Card>
      <Card><CardHeader title="Change password" />
        <div className="p-5"><FieldsForm key="pw" submitLabel="Update password" fields={[{ name: "currentPassword", label: "Current password", type: "password", required: true }, { name: "newPassword", label: "New password", type: "password", required: true, hint: "10+ characters with upper/lower case, number and symbol" }]}
          onSubmit={async (v) => { await api("/profile/password", { body: v }); toast.success("Password changed"); }} /></div></Card>
      <Card className="border-red-200"><CardHeader title="Delete account" subtitle="Removes your personal details. Prescriptions, orders and payments are retained for record-keeping." />
        <div className="p-5"><Button variant="danger" onClick={() => setDel(true)}>Delete my account</Button></div></Card>
      <ConfirmDialog open={del} onClose={() => setDel(false)} title="Delete your account?" danger confirmLabel="Delete account" message={<><p className="mb-3">This can&apos;t be undone. Accounts with active orders can&apos;t be deleted.</p><Input label="Confirm your password" type="password" value={delPw} onChange={(e) => setDelPw(e.target.value)} /></>}
        onConfirm={async () => { await api("/profile", { method: "DELETE", body: { password: delPw } }); router.replace("/"); }} />
    </div>
  );
}
