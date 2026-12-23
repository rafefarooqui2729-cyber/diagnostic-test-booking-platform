import type { ReactNode } from "react";
import { DashboardShell, type NavItem } from "@/components/shell";
import { requireRole } from "@/server/guard";

const nav: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: "LayoutDashboard", exact: true },
  { href: "/dashboard/upload", label: "Upload Prescription", icon: "Upload" },
  { href: "/dashboard/prescriptions", label: "My Prescriptions", icon: "FileText" },
  { href: "/dashboard/quotations", label: "My Quotations", icon: "Receipt" },
  { href: "/dashboard/orders", label: "My Orders", icon: "ShoppingBag" },
  { href: "/tests", label: "Diagnostic Tests", icon: "FlaskConical" },
  { href: "/dashboard/cart", label: "My Test List", icon: "ShoppingCart" },
  { href: "/dashboard/addresses", label: "My Addresses", icon: "MapPin" },
  { href: "/dashboard/payments", label: "Payments", icon: "CreditCard" },
  { href: "/dashboard/notifications", label: "Notifications", icon: "Bell" },
  { href: "/dashboard/support", label: "Support", icon: "LifeBuoy" },
  { href: "/dashboard/profile", label: "Profile", icon: "User" },
];
export default async function Layout({ children }: { children: ReactNode }) {
  const user = await requireRole(["patient"]);
  return <DashboardShell nav={nav} user={user} roleLabel="Patient" notificationsHref="/dashboard/notifications">{children}</DashboardShell>;
}
