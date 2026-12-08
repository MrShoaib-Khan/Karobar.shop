
import type { OrderStatus } from "@/types/order";

export type OrderTab =
  | "All"
  | OrderStatus;

interface OrdersTabsProps {
  activeTab: OrderTab;
  onChange: (tab: OrderTab) => void;
  orders: { status: OrderStatus }[];
}

const tabs: OrderTab[] = [
  "All",
  "Pending",
  "Confirmed",
  "Processing",
  "Ready to Ship",
  "Shipped",
  "Delivered",
  "Cancelled",
  "Returned",
];

export default function OrdersTabs({
  activeTab,
  onChange,
  orders,
}: OrdersTabsProps) {
  return (
    <div className="overflow-x-auto border-b border-gray-200">
      <div className="flex min-w-max gap-6">
        {tabs.map((tab) => {
          const count =
            tab === "All"
              ? orders.length
              : orders.filter((o) => o.status === tab).length;

          return (
            <button
              key={tab}
              onClick={() => onChange(tab)}
              className={`border-b-2 px-1 pb-3 text-sm font-medium transition ${
                activeTab === tab
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-gray-500 hover:text-gray-900"
              }`}
            >
              {tab}
              <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
