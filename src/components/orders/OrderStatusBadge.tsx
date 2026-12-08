
import type { OrderStatus } from "@/types/order";

const styles: Record<OrderStatus, string> = {
  Pending: "bg-amber-50 text-amber-700",
  Confirmed: "bg-blue-50 text-blue-700",
  Processing: "bg-indigo-50 text-indigo-700",
  "Ready to Ship": "bg-purple-50 text-purple-700",
  Shipped: "bg-sky-50 text-sky-700",
  Delivered: "bg-green-50 text-green-700",
  Cancelled: "bg-red-50 text-red-700",
  Returned: "bg-orange-50 text-orange-700",
};

export default function OrderStatusBadge({
  status,
}: {
  status: OrderStatus;
}) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${styles[status]}`}
    >
      {status}
    </span>
  );
}
