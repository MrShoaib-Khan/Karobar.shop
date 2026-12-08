
"use client";

import {
  X,
  Phone,
  Mail,
  MapPin,
  ShoppingBag,
  CalendarDays,
  MessageCircle,
} from "lucide-react";

import type { Customer } from "@/types/customer";
import CustomerSegmentBadge from "./CustomerSegmentBadge";
import CustomerStatusBadge from "./CustomerStatusBadge";

interface CustomerDetailsProps {
  customer: Customer | null;
  onClose: () => void;
  onEdit: (customer: Customer) => void;
  onUpdateNotes: (id: string, notes: string) => void;
}

export default function CustomerDetails({
  customer,
  onClose,
  onEdit,
  onUpdateNotes,
}: CustomerDetailsProps) {
  if (!customer) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="h-full w-full max-w-2xl overflow-y-auto bg-gray-50 shadow-2xl">
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-gray-200 bg-white p-5">
          <div>
            <h2 className="text-lg font-bold text-gray-900">
              Customer Profile
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              {customer.customerNumber}
            </p>
          </div>

          <button
            onClick={onClose}
            className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
          >
            <X size={21} />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Profile */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-100 text-xl font-bold text-indigo-700">
                  {customer.name
                    .split(" ")
                    .map((word) => word[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase()}
                </div>

                <div>
                  <h3 className="text-lg font-bold text-gray-900">
                    {customer.name}
                  </h3>
                  <p className="mt-1 text-sm text-gray-500">
                    Customer since{" "}
                    {new Date(customer.createdAt).toLocaleDateString("en-PK")}
                  </p>
                  <div className="mt-2">
                    <CustomerSegmentBadge segment={customer.segment} />
                  </div>
                </div>
              </div>

              <button
                onClick={() => onEdit(customer)}
                className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                Edit Profile
              </button>
            </div>

            <div className="mt-5 border-t border-gray-100 pt-4">
              <CustomerStatusBadge status={customer.status} />
            </div>
          </div>

          {/* Statistics */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              {
                title: "Total Orders",
                value: customer.totalOrders,
              },
              {
                title: "Total Spent",
                value: `Rs. ${customer.totalSpent.toLocaleString("en-PK")}`,
              },
              {
                title: "Average Order",
                value: `Rs. ${customer.averageOrderValue.toLocaleString("en-PK")}`,
              },
            ].map((stat) => (
              <div
                key={stat.title}
                className="rounded-2xl border border-gray-200 bg-white p-4"
              >
                <p className="text-xs text-gray-500">{stat.title}</p>
                <p className="mt-2 text-lg font-bold text-gray-900">
                  {stat.value}
                </p>
              </div>
            ))}
          </div>

          {/* Contact */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <h3 className="mb-4 font-semibold text-gray-900">
              Contact Information
            </h3>

            <div className="space-y-4 text-sm text-gray-600">
              <div className="flex items-center gap-3">
                <Phone size={17} className="text-indigo-600" />
                {customer.phone}
              </div>

              <div className="flex items-center gap-3">
                <Mail size={17} className="text-indigo-600" />
                {customer.email || "No email provided"}
              </div>

              <div className="flex items-start gap-3">
                <MapPin size={17} className="mt-0.5 text-indigo-600" />
                <span>
                  {customer.address}, {customer.city},{" "}
                  {customer.province}, Pakistan
                </span>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <a
                href={`tel:${customer.phone}`}
                className="flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                <Phone size={16} />
                Call
              </a>

              <a
                href={`https://wa.me/${customer.phone.replace(/\D/g, "").replace(/^0/, "92")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 rounded-xl bg-green-50 px-4 py-2.5 text-sm font-semibold text-green-700 hover:bg-green-100"
              >
                <MessageCircle size={16} />
                WhatsApp
              </a>
            </div>
          </div>

          {/* Purchase history */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-gray-900">
                  Purchase History
                </h3>
                <p className="mt-1 text-xs text-gray-500">
                  Previous customer orders
                </p>
              </div>

              <ShoppingBag className="text-indigo-600" />
            </div>

            <div className="space-y-3">
              {customer.orders.map((order) => (
                <div
                  key={order.id}
                  className="rounded-xl border border-gray-100 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-indigo-600">
                      #{order.orderNumber}
                    </span>

                    <span className="text-xs text-gray-400">
                      {new Date(order.date).toLocaleDateString("en-PK")}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs text-gray-500">
                        {order.paymentMethod} · {order.status}
                      </p>
                    </div>

                    <p className="text-sm font-bold text-gray-900">
                      Rs. {order.total.toLocaleString("en-PK")}
                    </p>
                  </div>
                </div>
              ))}

              {customer.orders.length === 0 && (
                <div className="py-8 text-center">
                  <ShoppingBag className="mx-auto mb-2 text-gray-300" />
                  <p className="text-sm font-medium text-gray-700">
                    No purchase history
                  </p>
                  <p className="mt-1 text-xs text-gray-400">
                    Customer orders will appear here.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Internal notes */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <h3 className="mb-3 font-semibold text-gray-900">
              Internal Customer Notes
            </h3>

            <textarea
              key={customer.id}
              defaultValue={customer.notes}
              rows={4}
              placeholder="Write private notes about this customer..."
              className="w-full resize-none rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-indigo-500"
              id="customer-internal-notes"
            />

            <button
              onClick={() => {
                const input = document.getElementById(
                  "customer-internal-notes"
                ) as HTMLTextAreaElement | null;

                if (input) {
                  onUpdateNotes(customer.id, input.value);
                }
              }}
              className="mt-3 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Save Notes
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-gray-400">
            <CalendarDays size={14} />
            Last order:{" "}
            {customer.lastOrderAt
              ? new Date(customer.lastOrderAt).toLocaleDateString("en-PK")
              : "No orders yet"}
          </div>
        </div>
      </div>
    </div>
  );
}
