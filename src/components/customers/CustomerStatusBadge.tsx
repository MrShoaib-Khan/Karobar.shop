
import type { CustomerStatus } from "@/types/customer";

export default function CustomerStatusBadge({
  status,
}: {
  status: CustomerStatus;
}) {
  const styles: Record<CustomerStatus, string> = {
    Active: "bg-green-50 text-green-700",
    Inactive: "bg-gray-100 text-gray-600",
  };

  return (
    <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${styles[status]}`}>
      {status}
    </span>
  );
}
