"use client";
import { useState } from "react";
import { toast } from "sonner";
import { FieldsForm } from "@/components/forms";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Input, Modal, PageHeader, Pagination, StatusBadge, Table, TableSkeleton, Tabs, Td } from "@/components/ui";
import { api, fmtDate, qs, useApi, useDebounced } from "@/lib/client";
import { labelOf, ROLES } from "@/lib/constants";

interface U { id: string; name: string; email: string; phone: string | null; role: string; status: string; designation: string | null; emailVerified: boolean; lastLoginAt: string | null; createdAt: string; isDemo: boolean }
export default function Page() {
  const me = useApi<{ id: string; role: string }>("/auth/me");
  const isSuper = me.data?.role === "super_admin";
  const [tab, setTab] = useState<"patient" | "staff" | "admin">("patient");
  const [q, setQ] = useState(""); const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const role = tab === "admin" ? "" : tab;
  const { data, meta, loading, error, reload } = useApi<U[]>(`/admin/users${qs({ role: tab === "admin" ? undefined : role, q: dq, page })}`);
  const rows = tab === "admin" ? data?.filter((u) => u.role === "admin" || u.role === "super_admin") : data;
  const [create, setCreate] = useState(false); const [edit, setEdit] = useState<U | null>(null); const [toggle, setToggle] = useState<U | null>(null);
  return (
    <>
      <PageHeader title={isSuper ? "Users & roles" : "Patients & staff"} subtitle="Patient details are shown only for legitimate booking operations." action={(tab === "staff" || (tab === "admin" && isSuper)) && <Button onClick={() => setCreate(true)}>{tab === "staff" ? "Add staff" : "Add administrator"}</Button>} />
      <Tabs value={tab} onChange={(t) => { setTab(t); setPage(1); }} tabs={[{ id: "patient", label: "Patients" }, { id: "staff", label: "Collection staff" }, ...(isSuper ? [{ id: "admin" as const, label: "Administrators" }] : [])]} />
      <Card>
        <div className="border-b border-slate-100 p-4"><Input aria-label="Search users" placeholder="Search name, email or phone" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
        {loading && !data ? <TableSkeleton /> : error ? <ErrorState message={error.message} retry={reload} /> : !rows?.length ? <EmptyState title="No users found" /> : (
          <Table head={["Name", "Contact", "Role", "Status", "Last login", ""]}>
            {rows.map((u) => <tr key={u.id}><Td className="font-medium">{u.name} {u.isDemo && <Badge>Demo</Badge>}{!u.emailVerified && <Badge tone="amber">Unverified</Badge>}{u.designation && <span className="block text-xs font-normal text-slate-500">{u.designation}</span>}</Td><Td>{u.email}<span className="block text-xs text-slate-500">{u.phone ?? "—"}</span></Td><Td>{labelOf(u.role)}</Td><Td><StatusBadge status={u.status} /></Td><Td>{fmtDate(u.lastLoginAt)}</Td>
              <Td>{u.id !== me.data?.id && (u.role === "patient" || u.role === "staff" || isSuper) && <div className="flex flex-wrap gap-1">{!u.emailVerified && <Button size="sm" variant="secondary" onClick={async () => { try { await api(`/admin/users/${u.id}`, { method: "PATCH", body: { emailVerified: true } }); toast.success("Email marked verified"); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed to verify"); } }}>Verify email</Button>}<Button size="sm" variant="secondary" onClick={() => setEdit(u)}>Edit</Button><Button size="sm" variant="ghost" onClick={() => setToggle(u)}>{u.status === "active" ? "Disable" : "Activate"}</Button></div>}</Td></tr>)}
          </Table>
        )}
        <Pagination meta={meta} onPage={setPage} />
      </Card>
      <Modal open={create} onClose={() => setCreate(false)} title={tab === "staff" ? "Add collection staff" : "Add administrator"}>
        <FieldsForm submitLabel="Create account" initial={{ role: tab === "admin" ? "admin" : "staff" }} fields={[{ name: "name", label: "Full name", required: true }, { name: "email", label: "Email", type: "email", required: true }, { name: "phone", label: "Phone" }, { name: "designation", label: "Designation" },
          ...(isSuper ? [{ name: "role", label: "Role", type: "select" as const, required: true, options: [{ value: "staff", label: "Collection staff" }, { value: "admin", label: "Lab administrator" }, { value: "super_admin", label: "Super admin" }] }] : []),
          { name: "password", label: "Temporary password", type: "password", required: true, hint: "10+ chars with upper/lower case, number and symbol", full: true }]} onCancel={() => setCreate(false)}
          onSubmit={async (v) => { await api("/admin/users", { body: { ...v, role: isSuper ? v.role : "staff" } }); toast.success("Account created"); setCreate(false); reload(); }} />
      </Modal>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={`Edit ${edit?.name}`}>
        {edit && <FieldsForm initial={{ ...edit }} fields={[{ name: "name", label: "Name", required: true }, { name: "phone", label: "Phone" }, { name: "designation", label: "Designation" },
          ...(isSuper ? [{ name: "role", label: "Role", type: "select" as const, required: true, options: ROLES.map((r) => ({ value: r, label: labelOf(r) })) }] : []),
          { name: "newPassword", label: "Reset password (leave blank to keep)", type: "password", full: true }]} onCancel={() => setEdit(null)}
          onSubmit={async (v) => { const b: Record<string, unknown> = { name: v.name, phone: v.phone, designation: v.designation }; if (isSuper && v.role !== edit.role) b.role = v.role; if (v.newPassword) b.newPassword = v.newPassword; await api(`/admin/users/${edit.id}`, { method: "PATCH", body: b }); toast.success("User updated"); setEdit(null); reload(); }} />}
      </Modal>
      <ConfirmDialog open={!!toggle} onClose={() => setToggle(null)} danger={toggle?.status === "active"} title={`${toggle?.status === "active" ? "Disable" : "Activate"} ${toggle?.name}?`} message={toggle?.status === "active" ? "They will be signed out and unable to log in." : "They will be able to log in again."} confirmLabel="Confirm"
        onConfirm={async () => { await api(`/admin/users/${toggle!.id}`, { method: "PATCH", body: { status: toggle!.status === "active" ? "disabled" : "active" } }); toast.success("Account updated"); reload(); }} />
    </>
  );
}
