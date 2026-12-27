"use client";
import { AlertTriangle, Check, Copy, ShieldCheck, Stethoscope, User } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Card } from "@/components/ui";

export interface DemoAccount {
  id: "patient" | "staff" | "admin";
  label: string;
  portal: string;
  email: string;
  password: string;
  tone: "teal" | "blue" | "purple";
}

const ICONS = {
  patient: User,
  staff: Stethoscope,
  admin: ShieldCheck,
} as const;

export function buildDemoAccounts(password: string): DemoAccount[] {
  return [
    {
      id: "patient",
      label: "Patient",
      portal: "Patient Portal (/login)",
      email: "patient@example.com",
      password,
      tone: "teal",
    },
    {
      id: "staff",
      label: "Collection Staff",
      portal: "Staff Portal (/admin/login)",
      email: "staff@example.com",
      password,
      tone: "blue",
    },
    {
      id: "admin",
      label: "Lab Admin",
      portal: "Admin Panel (/admin/login)",
      email: "admin@example.com",
      password,
      tone: "purple",
    },
  ];
}

export function DemoCredentials({
  password,
  highlight,
}: {
  password: string;
  highlight?: "patient" | "staff_admin";
}) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const accounts = buildDemoAccounts(password);

  const copy = async (key: string, value: string, what: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        throw new Error("Clipboard API unavailable");
      }
      setCopiedKey(key);
      toast.success(`${what} copied`);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      toast.error(`Could not copy ${what.toLowerCase()}. Please select and copy it manually.`);
    }
  };

  return (
    <Card className="mt-5 overflow-hidden border-teal-200 bg-white shadow-sm" aria-label="Demo Login Credentials">
      <div className="border-b border-slate-100 bg-gradient-to-r from-slate-50 to-teal-50/60 px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-brand-950">Demo Login Credentials</h2>
          <Badge tone="teal">Fictional Demo Data</Badge>
        </div>
        <p role="note" className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span>Demo accounts are for testing only. Do not upload real patient information.</span>
        </p>
      </div>
      <div className="divide-y divide-slate-100">
        {accounts.map((acct) => {
          const Icon = ICONS[acct.id];
          const isHighlighted =
            (highlight === "patient" && acct.id === "patient") ||
            (highlight === "staff_admin" && (acct.id === "staff" || acct.id === "admin"));
          const emailKey = `${acct.id}-email`;
          const pwKey = `${acct.id}-pw`;
          return (
            <div
              key={acct.id}
              className={`px-5 py-3.5 ${isHighlighted ? "bg-teal-50/30" : ""}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-brand-800">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{acct.label}</span>
                      <Badge tone={acct.tone}>{acct.id === "patient" ? "Patient" : acct.id === "staff" ? "Staff" : "Admin"}</Badge>
                    </div>
                    <p className="text-[11px] text-slate-500">{acct.portal}</p>
                  </div>
                </div>
              </div>
              <dl className="mt-2.5 grid gap-2 text-xs sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Email</dt>
                  <dd className="mt-0.5 truncate font-mono text-slate-800">{acct.email}</dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Password</dt>
                  <dd className="mt-0.5 truncate font-mono text-slate-800">{acct.password}</dd>
                </div>
              </dl>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  aria-label={`Copy email for ${acct.label}`}
                  onClick={() => copy(emailKey, acct.email, `${acct.label} email`)}
                >
                  {copiedKey === emailKey ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === emailKey ? "Copied" : "Copy Email"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  aria-label={`Copy password for ${acct.label}`}
                  onClick={() => copy(pwKey, acct.password, `${acct.label} password`)}
                >
                  {copiedKey === pwKey ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === pwKey ? "Copied" : "Copy Password"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
