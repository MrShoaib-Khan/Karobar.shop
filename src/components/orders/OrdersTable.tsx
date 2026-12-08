
import { Eye, MoreHorizontal, ShoppingBag } from "lucide-react";

import type { Order } from "@/types/order";
import OrderStatusBadge from "./OrderStatusBadge";
import PaymentStatusBadge from "./PaymentStatusBadge";

interface OrdersTableProps {
  orders: Order[];
  onView: (order: Order) => void;
}

export default function OrdersTable({
  orders,
  onView,
}: OrdersTableProps) {
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <div className="flex items-center justify-between border-b border-gray-100 p-5">
        <div>
          <h2 className="font-semibold text-gray-900">
            Order List
          </h2>
          <p className="mt-1 text-xs text-gray-500">
            View and manage customer orders
          </p>
        </div>

        <MoreHorizontal className="text-gray-400" />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[1050px] text-left">
          <thead className="bg-gray-50">
            <tr className="text-xs uppercase tracking-wider text-gray-500">
              <th className="px-5 py-4">Order ID</th>
              <th className="px-5 py-4">Customer</th>
              <th className="px-5 py-4">Date</th>
              <th className="px-5 py-4">Items</th>
              <th className="px-5 py-4">Total</th>
              <th className="px-5 py-4">Payment</th>
              <th className="px-5 py-4">Order Status</th>
              <th className="px-5 py-4 text-right">Action</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-gray-100">
            {orders.map((order) => (
              <tr
                key={order.id}
                className="transition hover:bg-gray-50"
              >
                <td className="px-5 py-4">
                  <p className="font-semibold text-indigo-600">
                    #{order.orderNumber}
                  </p>
                  <p className="mt-1 text-xs text-gray-400">
                    {order.paymentMethod}
                  </p>
                </td>

                <td className="px-5 py-4">
                  <p className="font-medium text-gray-900">
                    {order.customer.name}
                  </p>
                  <p className="mt-1 text-xs text-gray-500">
                    {order.customer.phone}
                  </p>
                </td>

                <td className="px-5 py-4 text-sm text-gray-600">
                  {new Date(order.createdAt).toLocaleDateString(
                    "en-PK",
                    {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    }
                  )}
                </td>

                <td className="px-5 py-4">
                  <div className="flex items-center gap-2">
                    <ShoppingBag size={16} className="text-gray-400" />
                    <span className="text-sm text-gray-700">
                      {order.items.reduce(
                        (sum, item) => sum + item.quantity,
                        0
                      )}{" "}
                      items
                    </span>
                  </div>
                </td>

                <td className="px-5 py-4 text-sm font-semibold text-gray-900">
                  Rs. {order.total.toLocaleString("en-PK")}
                </td>

                <td className="px-5 py-4">
                  <p className="mb-2 text-xs text-gray-500">
                    {order.paymentMethod}
                  </p>
                  <PaymentStatusBadge status={order.paymentStatus} />
                </td>

                <td className="px-5 py-4">
                  <OrderStatusBadge status={order.status} />
                </td>

                <td className="px-5 py-4 text-right">
                  <button
                    onClick={() => onView(order)}
                    className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-indigo-50 hover:text-indigo-600"
                  >
                    <Eye size={15} />
                    View
                  </button>
                </td>
              </tr>
            ))}

            {orders.length === 0 && (
              <tr>
                <td colSpan={8} className="py-16 text-center">
                  <ShoppingBag
                    size={35}
                    className="mx-auto mb-3 text-gray-300"
                  />
                  <p className="font-medium text-gray-700">
                    No orders found
                  </p>
                  <p className="mt-1 text-sm text-gray-500">
                    Try changing your filters.
                  </p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
