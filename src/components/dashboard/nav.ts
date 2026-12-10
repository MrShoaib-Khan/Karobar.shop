import {
  Bot,
  ChartNoAxesCombined,
  Inbox,
  LayoutDashboard,
  Megaphone,
  MessageCircle,
  Package,
  RotateCcw,
  Settings,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface NavLeaf {
  label: string;
  href: string;
}

export interface NavItem {
  label: string;
  /** Omit for "coming soon" items (not a route). */
  href?: string;
  icon: LucideIcon;
  badge?: string;
  /** A live count next to the label (hidden when 0). */
  count?: "inbox";
  soon?: boolean;
  children?: NavLeaf[];
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

/** Every sidebar destination lives under /dashboard. */
export const NAV_GROUPS: NavGroup[] = [
  {
    title: "Main menu",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { label: "Products", href: "/dashboard/products", icon: Package },
      { label: "Orders", href: "/dashboard/orders", icon: ShoppingCart },
      { label: "Customers", href: "/dashboard/customers", icon: Users },
    ],
  },
  {
    title: "Communication",
    items: [
      { label: "Inbox", href: "/dashboard/inbox", icon: Inbox, count: "inbox" },
      {
        label: "Social Channels",
        href: "/dashboard/channels",
        icon: MessageCircle,
        children: [
          { label: "All channels", href: "/dashboard/channels" },
          { label: "WhatsApp", href: "/dashboard/channels/whatsapp" },
          { label: "Instagram", href: "/dashboard/channels/instagram" },
        ],
      },
      { label: "AI Agent", href: "/dashboard/ai-agent", icon: Bot, badge: "New" },
    ],
  },
  {
    title: "Business",
    items: [
      { label: "Shipping", href: "/dashboard/shipping", icon: Truck },
      { label: "Payments", href: "/dashboard/payments", icon: Wallet },
      { label: "Returns", href: "/dashboard/returns", icon: RotateCcw },
      { label: "Reports", href: "/dashboard/reports", icon: ChartNoAxesCombined },
      { label: "Marketing", icon: Megaphone, soon: true },
      { label: "Settings", href: "/dashboard/settings", icon: Settings },
    ],
  },
];

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Pages reached from the header rather than the sidebar. */
const EXTRA_TITLES: NavLeaf[] = [{ label: "Notifications", href: "/dashboard/notifications" }];

/** Page title for the header, from the most specific matching nav entry. */
export function titleForPath(pathname: string): string {
  let best: { label: string; len: number } = { label: "Dashboard", len: 0 };
  for (const e of EXTRA_TITLES) if (isActivePath(pathname, e.href)) best = { label: e.label, len: e.href.length };
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      const entries: NavLeaf[] = [...(item.href ? [{ label: item.label, href: item.href }] : []), ...(item.children ?? []).filter((c) => c.href !== item.href)];
      for (const e of entries) {
        if (isActivePath(pathname, e.href) && e.href.length > best.len) best = { label: e.label, len: e.href.length };
      }
    }
  }
  return best.label;
}
