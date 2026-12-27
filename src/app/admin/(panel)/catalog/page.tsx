"use client";
import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FieldsForm, type FieldDef } from "@/components/forms";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Input, Modal, PageHeader, Pagination, Select, Table, TableSkeleton, Tabs, Td } from "@/components/ui";
import { api, qs, useApi, useDebounced } from "@/lib/client";
import { rupees } from "@/lib/constants";

interface Cat { id: string; name: string; slug: string; description: string | null; sortOrder: number; active: boolean; testCount: number }
interface T { id: string; code: string; name: string; categoryId: string; categoryName: string; description: string | null; preparation: string | null; sampleType: string; turnaround: string; price: number; available: boolean; homeCollection: boolean; fastingRequired: boolean; fastingHours: number | null; active: boolean }
interface Pk { id: string; name: string; description: string | null; price: number; active: boolean; tests: { testId: string; name: string }[]; individualTotal: number }

function Tests({ cats }: { cats: Cat[] }) {
  const [q, setQ] = useState(""); const [category, setCategory] = useState(""); const [sort, setSort] = useState("name"); const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, meta, loading, error, reload } = useApi<T[]>(`/admin/tests${qs({ q: dq, category, sort, page, limit: 12 })}`);
  const [edit, setEdit] = useState<T | "new" | null>(null); const [del, setDel] = useState<T | null>(null);
  const fields: FieldDef[] = [
    { name: "code", label: "Test code", required: true, maxLength: 20 }, { name: "name", label: "Test name", required: true },
    { name: "categoryId", label: "Category", type: "select", required: true, options: cats.map((c) => ({ value: c.id, label: c.name })) }, { name: "price", label: "Price (₹)", type: "number", required: true },
    { name: "sampleType", label: "Sample type" }, { name: "turnaround", label: "Report turnaround" },
    { name: "description", label: "Description", type: "textarea" }, { name: "preparation", label: "Preparation instructions (only if officially available)", type: "textarea" },
    { name: "fastingRequired", label: "Fasting required", type: "checkbox" }, { name: "fastingHours", label: "Fasting hours", type: "number" },
    { name: "available", label: "Available for booking", type: "checkbox" }, { name: "homeCollection", label: "Home collection available", type: "checkbox" }, { name: "active", label: "Enabled (visible in catalogue)", type: "checkbox" },
  ];
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
        <div className="min-w-48 flex-1"><Input aria-label="Search tests" placeholder="Search name or code" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
        <Select aria-label="Category" className="w-48" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}><option value="">All categories</option>{cats.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}</Select>
        <Select aria-label="Sort" className="w-44" value={sort} onChange={(e) => setSort(e.target.value)}><option value="name">Name A–Z</option><option value="price_asc">Price ↑</option><option value="price_desc">Price ↓</option><option value="newest">Newest</option></Select>
        <Button onClick={() => setEdit("new")}>Add test</Button>
      </div>
      {loading && !data ? <TableSkeleton /> : error ? <ErrorState message={error.message} retry={reload} /> : !data?.length ? <EmptyState title="No tests found" /> : (
        <Table head={["Code", "Name", "Category", "Price", "Status", ""]}>
          {data.map((t) => <tr key={t.id}><Td className="font-mono text-xs">{t.code}</Td><Td className="font-medium">{t.name}</Td><Td>{t.categoryName}</Td><Td>{rupees(t.price)}</Td>
            <Td>{t.active ? (t.available ? <Badge tone="green">Active</Badge> : <Badge tone="amber">Unavailable</Badge>) : <Badge tone="red">Disabled</Badge>}</Td>
            <Td><div className="flex gap-1"><Button size="sm" variant="ghost" aria-label={`Edit ${t.name}`} onClick={() => setEdit(t)}><Pencil className="h-4 w-4" /></Button><Button size="sm" variant="ghost" aria-label={`Delete ${t.name}`} onClick={() => setDel(t)}><Trash2 className="h-4 w-4 text-red-600" /></Button></div></Td></tr>)}
        </Table>
      )}
      <Pagination meta={meta} onPage={setPage} />
      <Modal size="lg" open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add test" : "Edit test"}>
        {edit && <FieldsForm fields={fields} initial={edit === "new" ? { available: true, homeCollection: true, active: true, sampleType: "Blood", turnaround: "24 hours" } : { ...edit }} onCancel={() => setEdit(null)} onSubmit={async (v) => {
          if (edit === "new") await api("/admin/tests", { body: v }); else await api(`/admin/tests/${edit.id}`, { method: "PATCH", body: v });
          toast.success("Test saved"); setEdit(null); reload(); }} />}
      </Modal>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} danger title={`Remove ${del?.name}?`} message="The test is removed from the catalogue. Past quotations and orders keep their records." confirmLabel="Remove" onConfirm={async () => { await api(`/admin/tests/${del!.id}`, { method: "DELETE" }); toast.success("Test removed"); reload(); }} />
    </Card>
  );
}

function Categories({ cats, reload }: { cats: Cat[]; reload: () => void }) {
  const [edit, setEdit] = useState<Cat | "new" | null>(null); const [del, setDel] = useState<Cat | null>(null);
  return (
    <Card>
      <div className="flex justify-end border-b border-slate-100 p-4"><Button onClick={() => setEdit("new")}>Add category</Button></div>
      <Table head={["Name", "Tests", "Order", "Status", ""]}>
        {cats.map((c) => <tr key={c.id}><Td className="font-medium">{c.name}</Td><Td>{c.testCount}</Td><Td>{c.sortOrder}</Td><Td>{c.active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Disabled</Badge>}</Td>
          <Td><div className="flex gap-1"><Button size="sm" variant="ghost" aria-label={`Edit ${c.name}`} onClick={() => setEdit(c)}><Pencil className="h-4 w-4" /></Button><Button size="sm" variant="ghost" aria-label={`Delete ${c.name}`} onClick={() => setDel(c)}><Trash2 className="h-4 w-4 text-red-600" /></Button></div></Td></tr>)}
      </Table>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add category" : "Edit category"}>
        {edit && <FieldsForm initial={edit === "new" ? { active: true, sortOrder: 0 } : { ...edit }} fields={[{ name: "name", label: "Name", required: true }, { name: "sortOrder", label: "Display order", type: "number" }, { name: "description", label: "Description", type: "textarea" }, { name: "active", label: "Active", type: "checkbox" }]} onCancel={() => setEdit(null)}
          onSubmit={async (v) => { if (edit === "new") await api("/admin/categories", { body: v }); else await api(`/admin/categories/${edit.id}`, { method: "PATCH", body: v }); toast.success("Category saved"); setEdit(null); reload(); }} />}
      </Modal>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} danger title={`Delete ${del?.name}?`} message="Only empty categories can be deleted." confirmLabel="Delete" onConfirm={async () => { await api(`/admin/categories/${del!.id}`, { method: "DELETE" }); toast.success("Category deleted"); reload(); }} />
    </Card>
  );
}

function Packages() {
  const { data, reload } = useApi<Pk[]>("/admin/packages");
  const all = useApi<T[]>("/admin/tests?limit=100&sort=name");
  const [edit, setEdit] = useState<Pk | "new" | null>(null); const [del, setDel] = useState<Pk | null>(null);
  return (
    <Card>
      <div className="flex justify-end border-b border-slate-100 p-4"><Button onClick={() => setEdit("new")}>Add package</Button></div>
      {!data ? <TableSkeleton /> : data.length === 0 ? <EmptyState title="No packages yet" /> : (
        <Table head={["Package", "Tests", "Price", "Status", ""]}>
          {data.map((p) => <tr key={p.id}><Td className="font-medium">{p.name}</Td><Td>{p.tests.length}</Td><Td>{rupees(p.price)}<span className="block text-xs text-slate-400">Individually {rupees(p.individualTotal)}</span></Td><Td>{p.active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Disabled</Badge>}</Td>
            <Td><div className="flex gap-1"><Button size="sm" variant="ghost" aria-label={`Edit ${p.name}`} onClick={() => setEdit(p)}><Pencil className="h-4 w-4" /></Button><Button size="sm" variant="ghost" aria-label={`Delete ${p.name}`} onClick={() => setDel(p)}><Trash2 className="h-4 w-4 text-red-600" /></Button></div></Td></tr>)}
        </Table>
      )}
      <Modal size="lg" open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "Add package" : "Edit package"}>
        {edit && <FieldsForm initial={edit === "new" ? { active: true, testIds: [] } : { ...edit, testIds: edit.tests.map((t) => t.testId) }} fields={[{ name: "name", label: "Package name", required: true }, { name: "price", label: "Package price (₹)", type: "number", required: true }, { name: "description", label: "Description", type: "textarea" }, { name: "testIds", label: "Included tests", type: "multiselect", options: (all.data ?? []).map((t) => ({ value: t.id, label: `${t.name} (${t.code})` })) }, { name: "active", label: "Active", type: "checkbox" }]} onCancel={() => setEdit(null)}
          onSubmit={async (v) => { if (edit === "new") await api("/admin/packages", { body: v }); else await api(`/admin/packages/${edit.id}`, { method: "PATCH", body: v }); toast.success("Package saved"); setEdit(null); reload(); }} />}
      </Modal>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} danger title={`Remove ${del?.name}?`} confirmLabel="Remove" onConfirm={async () => { await api(`/admin/packages/${del!.id}`, { method: "DELETE" }); toast.success("Package removed"); reload(); }} />
    </Card>
  );
}

export default function Page() {
  const [tab, setTab] = useState<"tests" | "categories" | "packages">("tests");
  const cats = useApi<Cat[]>("/admin/categories");
  return (
    <>
      <PageHeader title="Catalogue & packages" subtitle="Only administrators can change the official catalogue and prices. Changes are audited." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "tests", label: "Diagnostic tests" }, { id: "categories", label: "Categories" }, { id: "packages", label: "Packages" }]} />
      {tab === "tests" && <Tests cats={cats.data ?? []} />}
      {tab === "categories" && <Categories cats={cats.data ?? []} reload={cats.reload} />}
      {tab === "packages" && <Packages />}
    </>
  );
}
