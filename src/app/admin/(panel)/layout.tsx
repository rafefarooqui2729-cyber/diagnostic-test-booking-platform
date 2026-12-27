import type { ReactNode } from "react";
import { DashboardShell, type NavItem } from "@/components/shell";
import { requireRole } from "@/server/guard";

export default async function Layout({ children }: { children: ReactNode }) {
  const user = await requireRole(["admin", "super_admin"]);
  const nav: NavItem[] = [
    { href: "/admin", label: "Overview", icon: "LayoutDashboard", exact: true },
    { href: "/admin/prescriptions", label: "Prescription Reviews", icon: "ClipboardList" },
    { href: "/admin/orders", label: "Orders & Bookings", icon: "ShoppingBag" },
    { href: "/admin/catalog", label: "Catalog & Packages", icon: "FlaskConical" },
    { href: "/admin/users", label: user.role === "super_admin" ? "Users & Roles" : "Patients & Staff", icon: "Users" },
    { href: "/admin/payments", label: "Payments & Invoices", icon: "CreditCard" },
    { href: "/admin/support", label: "Support", icon: "LifeBuoy" },
    { href: "/admin/reports", label: "Reports", icon: "BarChart3" },
    { href: "/admin/audit", label: user.role === "super_admin" ? "Audit & Security" : "Audit Logs", icon: "ScrollText" },
    { href: "/admin/settings", label: "Settings", icon: "Settings" },
    { href: "/admin/notifications", label: "Notifications", icon: "Bell" },
  ];
  return <DashboardShell nav={nav} user={user} roleLabel={user.role === "super_admin" ? "Super Admin" : "Lab Admin"} notificationsHref="/admin/notifications" searchHref="/admin/orders">{children}</DashboardShell>;
}
