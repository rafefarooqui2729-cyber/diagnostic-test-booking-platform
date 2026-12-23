import { sql } from "drizzle-orm";
import { db } from "@/db";
import { labNow } from "../util";

type Row = Record<string, unknown>;
const q = async <T extends Row>(s: ReturnType<typeof sql>) => (await db.execute<T>(s)).rows;

/** All figures are aggregated from recorded orders/payments – nothing is estimated or fabricated. */
export async function dashboardStats(from?: string, to?: string) {
  const today = labNow().date;
  const f = from ? new Date(from) : new Date("1970-01-01");
  const t = to ? new Date(to + "T23:59:59") : new Date("2999-01-01");
  const [counts] = await q<{ patients: number; orders: number; pending_reviews: number; confirmed: number; today: number; completed: number; cancelled: number; open_tickets: number }>(sql`
    select
      (select count(*)::int from users where role='patient' and deleted_at is null) as patients,
      (select count(*)::int from orders where created_at between ${f} and ${t}) as orders,
      (select count(*)::int from prescriptions where status in ('submitted','under_review') and deleted_at is null) as pending_reviews,
      (select count(*)::int from orders where status in ('confirmed','staff_assigned','collection_scheduled','staff_on_the_way') and created_at between ${f} and ${t}) as confirmed,
      (select count(*)::int from orders where collection_date = ${today} and status <> 'cancelled') as today,
      (select count(*)::int from orders where status='completed' and created_at between ${f} and ${t}) as completed,
      (select count(*)::int from orders where status='cancelled' and created_at between ${f} and ${t}) as cancelled,
      (select count(*)::int from support_tickets where status in ('open','in_progress')) as open_tickets`);
  const [rev] = await q<{ collected: number; pending: number; refunded: number }>(sql`
    select
      coalesce(sum(amount - refunded_amount) filter (where status in ('paid','partially_refunded','refund_initiated') and paid_at between ${f} and ${t}),0)::int as collected,
      coalesce(sum(amount) filter (where status in ('pending','initiated') and created_at between ${f} and ${t}),0)::int as pending,
      coalesce(sum(refunded_amount) filter (where created_at between ${f} and ${t}),0)::int as refunded
    from payments`);
  const byMethod = await q<{ method: string; total: number }>(sql`
    select method::text, coalesce(sum(amount - refunded_amount),0)::int as total from payments
    where status in ('paid','partially_refunded','refund_initiated') and paid_at between ${f} and ${t} group by method`);
  const perDay = await q<{ day: string; orders: number }>(sql`
    select to_char(d::date,'DD Mon') as day, coalesce(c.n,0)::int as orders
    from generate_series((${today}::date - interval '13 days'), ${today}::date, interval '1 day') d
    left join (select created_at::date as cd, count(*) n from orders group by 1) c on c.cd = d::date
    order by d`);
  const byStatus = await q<{ status: string; count: number }>(sql`
    select status::text, count(*)::int as count from orders where created_at between ${f} and ${t} group by status order by count desc`);
  return { counts, revenue: rev, revenueByMethod: byMethod, ordersPerDay: perDay, ordersByStatus: byStatus, today };
}
