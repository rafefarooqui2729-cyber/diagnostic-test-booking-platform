"use client";
import { toast } from "sonner";
import { FieldsForm } from "@/components/forms";
import { Card } from "@/components/ui";
import { api } from "@/lib/client";
import { useState } from "react";

export function ContactForm() {
  const [key, setKey] = useState(0);
  return (
    <Card className="p-6">
      <FieldsForm key={key} submitLabel="Send message" fields={[
        { name: "name", label: "Your name", required: true }, { name: "email", label: "Email", type: "email", required: true },
        { name: "subject", label: "Subject", full: true }, { name: "message", label: "Message", type: "textarea", maxLength: 3000 },
      ]} onSubmit={async (v) => { const r = await api("/contact", { body: v }); toast.success(r.message); setKey((k) => k + 1); }} />
    </Card>
  );
}
