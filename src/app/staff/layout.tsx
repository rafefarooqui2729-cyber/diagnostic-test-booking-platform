import type { ReactNode } from "react";
import { DashboardShell, type NavItem } from "@/components/shell";
import { requireRole } from "@/server/guard";

const nav: NavItem[] = [
  { href: "/staff", label: "My Collections", icon: "CalendarClock", exact: true },
  { href: "/staff/history", label: "Work History", icon: "ListChecks" },
  { href: "/staff/notifications", label: "Notifications", icon: "Bell" },
];
export default async function Layout({ children }: { children: ReactNode }) {
  const user = await requireRole(["staff"]);
  return <DashboardShell nav={nav} user={user} roleLabel="Collection Staff" notificationsHref="/staff/notifications">{children}</DashboardShell>;
}
