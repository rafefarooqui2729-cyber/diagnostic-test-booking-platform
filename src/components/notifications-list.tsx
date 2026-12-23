"use client";
import { Bell } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader, Card, Button, EmptyState, ErrorState, Pagination, TableSkeleton, cx } from "@/components/ui";
import { api, fmtDateTime, useApi } from "@/lib/client";

interface N { id: string; title: string; message: string; link: string | null; readAt: string | null; createdAt: string }
export function NotificationsList() {
  const [page, setPage] = useState(1);
  const { data, meta, loading, error, reload } = useApi<N[]>(`/notifications?page=${page}&limit=15`);
  const markAll = async () => { try { await api("/notifications/read", { body: {} }); toast.success("All notifications marked as read"); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } };
  const markOne = (id: string) => api("/notifications/read", { body: { ids: [id] } }).then(reload).catch(() => undefined);
  return (
    <>
      <PageHeader title="Notifications" subtitle={meta?.unread ? `${meta.unread} unread` : "You're all caught up"} action={<Button variant="secondary" onClick={markAll} disabled={!meta?.unread}>Mark all as read</Button>} />
      <Card>
        {loading && !data ? <TableSkeleton /> : error ? <ErrorState message={error.message} retry={reload} /> : !data?.length ? <EmptyState icon={<Bell className="h-6 w-6" />} title="No notifications yet" text="Updates about your prescriptions, quotations and bookings appear here." /> : (
          <ul className="divide-y divide-slate-100">
            {data.map((n) => (
              <li key={n.id} className={cx("flex gap-3 px-5 py-4", !n.readAt && "bg-brand-50/50")}>
                <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-teal-600")} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900">{n.title}</p>
                  <p className="text-sm text-slate-600">{n.message}</p>
                  <p className="mt-1 text-xs text-slate-400">{fmtDateTime(n.createdAt)}</p>
                </div>
                {n.link && <Link href={n.link} onClick={() => markOne(n.id)} className="self-center text-sm font-medium text-brand-700 hover:underline">View</Link>}
                {!n.readAt && !n.link && <button onClick={() => markOne(n.id)} className="self-center text-xs text-slate-500 underline">Mark read</button>}
              </li>
            ))}
          </ul>
        )}
        <Pagination meta={meta} onPage={setPage} />
      </Card>
    </>
  );
}
