
import type { PaymentStatus } from "@/types/order";

const styles: Record<PaymentStatus, string> = {
  Pending: "bg-amber-50 text-amber-700",
  Paid: "bg-green-50 text-green-700",
  Failed: "bg-red-50 text-red-700",
  Refunded: "bg-purple-50 text-purple-700",
};

export default function PaymentStatusBadge({
  status,
}: {
  status: PaymentStatus;
}) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${styles[status]}`}
    >
      {status}
    </span>
  );
}
