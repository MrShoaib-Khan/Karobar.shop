import { ChartNoAxesCombined, HandCoins, History, Inbox, LayoutDashboard, Receipt, Store, UserPlus, type LucideIcon } from "lucide-react";

export interface AdminNavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  hint: string;
}

export const ADMIN_NAV: AdminNavItem[] = [
  { label: "Overview", href: "/admin", icon: LayoutDashboard, hint: "Today at a glance" },
  { label: "Sellers", href: "/admin/sellers", icon: Store, hint: "Every account" },
  { label: "Leads", href: "/admin/leads", icon: Inbox, hint: "Website enquiries" },
  { label: "Invites", href: "/admin/invites", icon: UserPlus, hint: "Bring in a business" },
  { label: "Invoices", href: "/admin/billing", icon: Receipt, hint: "Monthly bills" },
  { label: "Charges", href: "/admin/charges", icon: HandCoins, hint: "Charge a seller" },
  { label: "Finance", href: "/admin/finance", icon: ChartNoAxesCombined, hint: "Revenue & money owed" },
  { label: "Activity", href: "/admin/activity", icon: History, hint: "Who did what" },
];

export function isAdminActive(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  if (href === "/admin/billing") return pathname.startsWith("/admin/billing") || pathname.startsWith("/admin/invoices");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function adminTitle(pathname: string): string {
  return ADMIN_NAV.slice()
    .reverse()
    .find((n) => isAdminActive(pathname, n.href))?.label ?? "Admin";
}
