"use client";
import { ArrowLeft, Check, Eye, EyeOff, Lock, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, Card, Input } from "@/components/ui";
import { api, ApiClientError } from "@/lib/client";

export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-12">
      <Card className="p-7">
        <h1 className="text-2xl font-semibold tracking-tight text-brand-950">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </Card>
      {footer && <p className="mt-4 text-center text-sm text-slate-600">{footer}</p>}
    </div>
  );
}

function PasswordInput({ label, value, onChange, error, autoComplete }: { label: string; value: string; onChange: (v: string) => void; error?: string; autoComplete?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input label={label} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} error={error} autoComplete={autoComplete} required />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-3 top-[2.2rem] text-slate-500">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
    </div>
  );
}

const RULES: [string, (p: string) => boolean][] = [["At least 10 characters", (p) => p.length >= 10], ["Upper and lower case letters", (p) => /[a-z]/.test(p) && /[A-Z]/.test(p)], ["A number", (p) => /\d/.test(p)], ["A symbol", (p) => /[^A-Za-z0-9]/.test(p)]];
function Rules({ pw }: { pw: string }) {
  return (
    <ul className="mt-2 grid gap-1 text-xs" aria-label="Password requirements">
      {RULES.map(([t, f]) => <li key={t} className={`flex items-center gap-1.5 ${f(pw) ? "text-emerald-700" : "text-slate-500"}`}>{f(pw) ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}{t}</li>)}
    </ul>
  );
}

const homeFor = (role: string) => (role === "patient" ? "/dashboard" : role === "staff" ? "/staff" : "/admin");

/** Honors ?next= only for safe relative paths within the signed-in user's own portal (or public catalog).
 *  Prevents a super_admin/admin who opened /login?next=/dashboard/upload from being sent to the patient portal. */
export function resolvePostLoginTarget(role: string, next: string | null): string {
  const home = homeFor(role);
  if (!next || !next.startsWith("/") || next.startsWith("//")) return home;
  if (next === home || next.startsWith(home + "/") || next.startsWith(home + "?")) return next;
  if (next.startsWith("/tests") || next.startsWith("/packages") || next.startsWith("/service-areas")) return next;
  return home;
}

export function LoginForm() {
  const sp = useSearchParams();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <AuthCard title="Welcome back" subtitle="Sign in to manage prescriptions, quotations and bookings." footer={<>New here? <Link href="/register" className="font-medium text-brand-700 hover:underline">Create an account</Link></>}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true); setErr("");
        try {
          const r = await api<{ role: string }>("/auth/login", { body: { email, password } });
          const target = resolvePostLoginTarget(r.data.role, sp.get("next"));
          router.push(target); router.refresh();
        } catch (ex) { setErr(ex instanceof Error ? ex.message : "Sign in failed"); setBusy(false); }
      }}>
        <Input label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <PasswordInput label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
        {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        <Button type="submit" className="w-full" loading={busy}>Sign in</Button>
        <p className="text-center text-sm"><Link href="/forgot-password" className="text-brand-700 hover:underline">Forgot your password?</Link></p>
      </form>
      <div className="mt-6 border-t border-slate-100 pt-4 text-center">
        <p className="text-xs text-slate-500">Laboratory administrator or collection staff?</p>
        <Link href="/admin/login" className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-brand-800 hover:text-brand-950 hover:underline">
          <ShieldCheck className="h-4 w-4 text-teal-600" />
          Admin / Staff Login
        </Link>
      </div>
    </AuthCard>
  );
}

export function AdminLoginForm({ signedInPatientEmail }: { signedInPatientEmail?: string | null }) {
  const sp = useSearchParams();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [denied, setDenied] = useState(false);

  return (
    <div className="mx-auto flex min-h-[75vh] max-w-md flex-col justify-center px-4 py-12">
      <Card className="overflow-hidden border-brand-100 shadow-md">
        <div className="bg-gradient-to-br from-brand-950 via-brand-900 to-brand-800 px-7 py-6 text-white">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-teal-200 ring-1 ring-white/15">
            <ShieldCheck className="h-3.5 w-3.5" />
            Authorized Personnel Only
          </div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight">Admin &amp; Staff Portal</h1>
          <p className="mt-1 text-sm text-brand-100">Sign in to manage prescription reviews, quotations, collections, and laboratory operations.</p>
        </div>
        <div className="p-7">
          {signedInPatientEmail && (
            <div role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              You are currently signed in as a patient (<span className="font-medium">{signedInPatientEmail}</span>). Signing in below with an authorized staff or admin account will switch your session.
            </div>
          )}
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              setBusy(true);
              setErr("");
              setDenied(false);
              try {
                const r = await api<{ role: string }>("/auth/login", {
                  body: { email, password, portal: "staff_admin" },
                });
                const role = r.data.role;
                if (role !== "super_admin" && role !== "admin" && role !== "staff") {
                  setDenied(true);
                  setErr("Access denied. This portal is for laboratory administrators and collection staff only. Please use Patient Login.");
                  setBusy(false);
                  return;
                }
                const target = resolvePostLoginTarget(role, sp.get("next"));
                router.push(target);
                router.refresh();
              } catch (ex) {
                const isDenied = ex instanceof ApiClientError && ex.status === 403;
                setDenied(isDenied);
                setErr(ex instanceof Error ? ex.message : "Sign in failed");
                setBusy(false);
              }
            }}
          >
            <Input label="Work email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <PasswordInput label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
            {err && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                <p>{err}</p>
                {denied && (
                  <Link href="/login" className="mt-1.5 inline-block text-xs font-semibold text-brand-800 underline">
                    Go to Patient Login
                  </Link>
                )}
              </div>
            )}
            <Button type="submit" className="w-full" loading={busy}>
              Sign in to Portal
            </Button>
          </form>
          <div className="mt-5 flex items-center justify-center gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <Lock className="h-3.5 w-3.5 text-slate-400" />
            <span>Protected by role-based access control &amp; audit logging</span>
          </div>
          <p className="mt-4 text-center text-xs text-slate-500">
            Staff and admin accounts are provisioned by a Super Admin. Public admin registration is disabled.
          </p>
        </div>
      </Card>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-slate-600">
        <Link href="/login" className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
          <ArrowLeft className="h-4 w-4" />
          Patient Login
        </Link>
        <Link href="/" className="hover:text-brand-800 hover:underline">
          Back to website
        </Link>
      </div>
    </div>
  );
}

export function RegisterForm() {
  const router = useRouter();
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "", acceptTerms: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiClientError | null>(null);
  const set = (k: string, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));
  return (
    <AuthCard title="Create your account" subtitle="Register to upload prescriptions and book tests." footer={<>Already registered? <Link href="/login" className="font-medium text-brand-700 hover:underline">Sign in</Link></>}>
      <form className="space-y-4" noValidate onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true); setErr(null);
        try {
          const r = await api<{ verificationEmailSent?: boolean; demoVerificationAvailable?: boolean }>("/auth/register", { body: f });
          toast.success(r.message || "Account created.");
          router.push("/dashboard"); router.refresh();
        } catch (ex) { setErr(ex instanceof ApiClientError ? ex : new ApiClientError("Registration failed", 0)); setBusy(false); }
      }}>
        <Input label="Full name" value={f.name} onChange={(e) => set("name", e.target.value)} error={err?.fieldError("name")} autoComplete="name" />
        <Input label="Email" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} error={err?.fieldError("email")} autoComplete="email" />
        <Input label="Phone (optional)" type="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} error={err?.fieldError("phone")} autoComplete="tel" />
        <div><PasswordInput label="Password" value={f.password} onChange={(v) => set("password", v)} error={err?.fieldError("password")} autoComplete="new-password" /><Rules pw={f.password} /></div>
        <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={f.acceptTerms} onChange={(e) => set("acceptTerms", e.target.checked)} />
          <span>I agree to the <Link href="/terms" className="text-brand-700 underline" target="_blank">Terms</Link> and <Link href="/privacy" className="text-brand-700 underline" target="_blank">Privacy Policy</Link>.</span></label>
        {err?.fieldError("acceptTerms") && <p role="alert" className="text-xs text-red-600">{err.fieldError("acceptTerms")}</p>}
        {err && !err.errors.length && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err.message}</p>}
        <Button type="submit" className="w-full" loading={busy}>Create account</Button>
      </form>
    </AuthCard>
  );
}

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [err, setErr] = useState("");
  return (
    <AuthCard title="Forgot password" subtitle="Enter your email and we'll send a reset link." footer={<Link href="/login" className="font-medium text-brand-700 hover:underline">Back to sign in</Link>}>
      {done ? <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{done}</p> : (
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setErr("");
          try { const r = await api("/auth/forgot-password", { body: { email } }); setDone(r.message); } catch (ex) { setErr(ex instanceof Error ? ex.message : "Failed"); } finally { setBusy(false); }
        }}>
          <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          <Button type="submit" className="w-full" loading={busy}>Send reset link</Button>
        </form>
      )}
    </AuthCard>
  );
}

export function ResetForm() {
  const token = useSearchParams().get("token") ?? "";
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiClientError | null>(null);
  if (!token) return <AuthCard title="Invalid link" subtitle="This reset link is missing its token."><Link href="/forgot-password" className="text-brand-700 underline">Request a new link</Link></AuthCard>;
  return (
    <AuthCard title="Set a new password">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null);
        try { await api("/auth/reset-password", { body: { token, password: pw } }); toast.success("Password updated. Please sign in."); router.push("/login"); } catch (ex) { setErr(ex instanceof ApiClientError ? ex : null); setBusy(false); }
      }}>
        <div><PasswordInput label="New password" value={pw} onChange={setPw} error={err?.fieldError("password")} autoComplete="new-password" /><Rules pw={pw} /></div>
        {err && !err.errors.length && <p role="alert" className="text-sm text-red-600">{err.message}</p>}
        <Button type="submit" className="w-full" loading={busy}>Update password</Button>
      </form>
    </AuthCard>
  );
}

export function VerifyView() {
  const token = useSearchParams().get("token");
  const [state, setState] = useState<"loading" | "ok" | "err">(token ? "loading" : "err");
  const [msg, setMsg] = useState(token ? "" : "Missing verification token.");
  useEffect(() => {
    if (!token) return;
    api("/auth/verify-email", { body: { token } }).then(() => setState("ok")).catch((e: Error) => { setMsg(e.message); setState("err"); });
  }, [token]);
  return (
    <AuthCard title="Email verification">
      {state === "loading" && <p className="text-sm text-slate-600">Verifying…</p>}
      {state === "ok" && <p role="status" className="text-sm text-emerald-700">Your email has been verified. <Link href="/dashboard" className="underline">Continue</Link></p>}
      {state === "err" && <p role="alert" className="text-sm text-red-600">{msg}</p>}
    </AuthCard>
  );
}
