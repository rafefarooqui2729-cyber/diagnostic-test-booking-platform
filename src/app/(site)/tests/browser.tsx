"use client";
import { Search } from "lucide-react";
import { useState } from "react";
import { TestCard, type TestCardData } from "@/components/test-card";
import { EmptyState, ErrorState, Pagination, Select, Skeleton, Input } from "@/components/ui";
import { qs, useApi, useDebounced } from "@/lib/client";

export function CatalogBrowser() {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("name");
  const [maxPrice, setMaxPrice] = useState("");
  const [home, setHome] = useState(false);
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const cats = useApi<{ id: string; name: string; slug: string; testCount: number }[]>("/catalog/categories");
  const res = useApi<TestCardData[]>(`/catalog/tests${qs({ q: dq, category, sort, maxPrice, home: home || undefined, page, limit: 12 })}`);
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-4">
      <aside className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:sticky lg:top-24 lg:h-fit" aria-label="Filters">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-[2.1rem] h-4 w-4 text-slate-400" />
          <Input label="Search by name or code" className="pl-9" value={q} onChange={(e) => reset(setQ)(e.target.value)} placeholder="e.g. Lipid or LIP01" />
        </div>
        <Select label="Category" value={category} onChange={(e) => reset(setCategory)(e.target.value)}>
          <option value="">All categories</option>
          {cats.data?.map((c) => <option key={c.id} value={c.slug}>{c.name} ({c.testCount})</option>)}
        </Select>
        <Select label="Sort by" value={sort} onChange={(e) => reset(setSort)(e.target.value)}>
          <option value="name">Name (A–Z)</option><option value="name_desc">Name (Z–A)</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option>
        </Select>
        <Input label="Max price (₹)" type="number" min={0} value={maxPrice} onChange={(e) => reset(setMaxPrice)(e.target.value)} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={home} onChange={(e) => reset(setHome)(e.target.checked)} className="h-4 w-4 rounded" />Home collection available</label>
      </aside>
      <div className="lg:col-span-3">
        {res.loading && !res.data ? (
          <div className="grid gap-4 sm:grid-cols-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-44" />)}</div>
        ) : res.error ? <ErrorState message={res.error.message} retry={res.reload} /> : res.data?.length === 0 ? (
          <EmptyState title="No tests found" text="Try a different search or clear the filters." />
        ) : (
          <>
            <div className={`grid gap-4 sm:grid-cols-2 ${res.loading ? "opacity-60" : ""}`}>{res.data?.map((t) => <TestCard key={t.id} t={t} />)}</div>
            <div className="mt-4 rounded-xl bg-white ring-1 ring-slate-200"><Pagination meta={res.meta} onPage={setPage} /></div>
          </>
        )}
      </div>
    </div>
  );
}
