
import {
  Eye,
  Pencil,
  Trash2,
  Users,
} from "lucide-react";

import type { Customer } from "@/types/customer";

import CustomerStatusBadge from "./CustomerStatusBadge";
import CustomerSegmentBadge from "./CustomerSegmentBadge";

interface CustomersTableProps {
  customers: Customer[];
  onView: (customer: Customer) => void;
  onEdit: (customer: Customer) => void;
  onDelete: (customer: Customer) => void;
}

export default function CustomersTable({
  customers,
  onView,
  onEdit,
  onDelete,
}: CustomersTableProps) {
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <div className="flex items-center justify-between border-b border-gray-100 p-5">
        <div>
          <h2 className="font-semibold text-gray-900">
            All Customers
          </h2>
          <p className="mt-1 text-xs text-gray-500">
            Customer directory and purchase information
          </p>
        </div>

        <span className="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-600">
          {customers.length} Customers
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[1050px] text-left">
          <thead className="bg-gray-50">
            <tr className="text-xs uppercase tracking-wider text-gray-500">
              <th className="px-5 py-4">Customer</th>
              <th className="px-5 py-4">Location</th>
              <th className="px-5 py-4">Orders</th>
              <th className="px-5 py-4">Total Spent</th>
              <th className="px-5 py-4">Segment</th>
              <th className="px-5 py-4">Status</th>
              <th className="px-5 py-4 text-right">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-gray-100">
            {customers.map((customer) => (
              <tr
                key={customer.id}
                className="transition hover:bg-gray-50"
              >
                <td className="px-5 py-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
                      {customer.name
                        .split(" ")
                        .map((word) => word[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase()}
                    </div>

                    <div>
                      <p className="font-semibold text-gray-900">
                        {customer.name}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        {customer.email || customer.phone}
                      </p>
                    </div>
                  </div>
                </td>

                <td className="px-5 py-4">
                  <p className="text-sm font-medium text-gray-700">
                    {customer.city}
                  </p>
                  <p className="mt-1 text-xs text-gray-400">
                    {customer.province}
                  </p>
                </td>

                <td className="px-5 py-4 text-sm font-medium text-gray-700">
                  {customer.totalOrders}
                </td>

                <td className="px-5 py-4">
                  <p className="text-sm font-semibold text-gray-900">
                    Rs. {customer.totalSpent.toLocaleString("en-PK")}
                  </p>
                  <p className="mt-1 text-xs text-gray-400">
                    Avg. Rs. {customer.averageOrderValue.toLocaleString("en-PK")}
                  </p>
                </td>

                <td className="px-5 py-4">
                  <CustomerSegmentBadge segment={customer.segment} />
                </td>

                <td className="px-5 py-4">
                  <CustomerStatusBadge status={customer.status} />
                </td>

                <td className="px-5 py-4">
                  <div className="flex justify-end gap-1">
                    <button
                      title="View customer"
                      onClick={() => onView(customer)}
                      className="rounded-lg p-2 text-gray-500 hover:bg-indigo-50 hover:text-indigo-600"
                    >
                      <Eye size={17} />
                    </button>

                    <button
                      title="Edit customer"
                      onClick={() => onEdit(customer)}
                      className="rounded-lg p-2 text-gray-500 hover:bg-blue-50 hover:text-blue-600"
                    >
                      <Pencil size={17} />
                    </button>

                    <button
                      title="Delete customer"
                      onClick={() => onDelete(customer)}
                      className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}

            {customers.length === 0 && (
              <tr>
                <td colSpan={7} className="py-16 text-center">
                  <Users size={36} className="mx-auto mb-3 text-gray-300" />
                  <p className="font-semibold text-gray-700">
                    No customers found
                  </p>
                  <p className="mt-1 text-sm text-gray-400">
                    Try adjusting your filters or add a new customer.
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
