"use client";
import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Card, EmptyState, ErrorState, PageHeader, Pagination, StatusBadge, TableSkeleton } from "@/components/ui";
import { fmtDate, useApi } from "@/lib/client";

interface B { id: string; reference: string; status: string; collectionDate: string; slotStart: string; slotEnd: string; pincode: string | null; area: string | null }
export function StaffList({ scope }: { scope: "active" | "history" }) {
  const [page, setPage] = useState(1);
  const { data, meta, loading, error, reload } = useApi<B[]>(`/staff/bookings?scope=${scope}&page=${page}`);
  return (
    <>
      <PageHeader title={scope === "active" ? "My collections" : "Work history"} subtitle={scope === "active" ? "Bookings assigned to you that still need action." : "Collections you have completed or reported."} />
      <Card>
        {loading && !data ? <TableSkeleton /> : error ? <ErrorState message={error.message} retry={reload} /> : !data?.length ? <EmptyState icon={<CalendarClock className="h-6 w-6" />} title={scope === "active" ? "No assigned collections" : "No history yet"} text="Assignments from the laboratory appear here." /> : (
          <ul className="divide-y divide-slate-100">
            {data.map((b) => (
              <li key={b.id}><Link href={`/staff/${b.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50">
                <div><p className="font-medium">{b.reference}</p><p className="text-sm text-slate-600">{fmtDate(b.collectionDate)} · {b.slotStart}–{b.slotEnd}</p><p className="text-xs text-slate-500">{b.area ?? "—"} {b.pincode}</p></div>
                <StatusBadge status={b.status} /></Link></li>
            ))}
          </ul>
        )}
        <Pagination meta={meta} onPage={setPage} />
      </Card>
    </>
  );
}
