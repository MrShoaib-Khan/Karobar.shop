
"use client";

import type {
  OrderStatus,
  ShippingStatus,
} from "@/types/order";

interface UpdateOrderStatusProps {
  status: OrderStatus;
  shippingStatus: ShippingStatus;
  onStatusChange: (status: OrderStatus) => void;
  onShippingChange: (status: ShippingStatus) => void;
}

const orderStatuses: OrderStatus[] = [
  "Pending",
  "Confirmed",
  "Processing",
  "Ready to Ship",
  "Shipped",
  "Delivered",
  "Cancelled",
  "Returned",
];

const shippingStatuses: ShippingStatus[] = [
  "Not Booked",
  "Booked",
  "Picked Up",
  "In Transit",
  "Out for Delivery",
  "Delivered",
  "Returned",
];

export default function UpdateOrderStatus({
  status,
  shippingStatus,
  onStatusChange,
  onShippingChange,
}: UpdateOrderStatusProps) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5">
      <h3 className="mb-4 font-semibold text-gray-900">
        Update Order
      </h3>

      <div className="space-y-4">
        <div>
          <label className="mb-2 block text-sm font-medium text-gray-600">
            Order Status
          </label>

          <select
            value={status}
            onChange={(e) =>
              onStatusChange(e.target.value as OrderStatus)
            }
            className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-500"
          >
            {orderStatuses.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium text-gray-600">
            Shipping Status
          </label>

          <select
            value={shippingStatus}
            onChange={(e) =>
              onShippingChange(e.target.value as ShippingStatus)
            }
            className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-500"
          >
            {shippingStatuses.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

