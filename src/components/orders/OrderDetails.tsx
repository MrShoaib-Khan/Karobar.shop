
"use client";

import { X, MapPin, Phone, Mail, Truck } from "lucide-react";

import type { Order, OrderStatus, ShippingStatus } from "@/types/order";

import OrderStatusBadge from "./OrderStatusBadge";
import PaymentStatusBadge from "./PaymentStatusBadge";
import OrderTimeline from "./OrderTimeline";
import UpdateOrderStatus from "./UpdateOrderStatus";

interface OrderDetailsProps {
  order: Order | null;
  onClose: () => void;
  onUpdate: (
    id: string,
    changes: Partial<Order>
  ) => void;
}

export default function OrderDetails({
  order,
  onClose,
  onUpdate,
}: OrderDetailsProps) {
  if (!order) return null;

  const updateStatus = (status: OrderStatus) => {
    onUpdate(order.id, { status, updatedAt: new Date().toISOString() });
  };

  const updateShipping = (shippingStatus: ShippingStatus) => {
    onUpdate(order.id, {
      shippingStatus,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="h-full w-full max-w-3xl overflow-y-auto bg-gray-50 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-200 bg-white p-5">
          <div>
            <h2 className="text-xl font-bold text-gray-900">
              Order #{order.orderNumber}
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              Order details and fulfillment
            </p>
          </div>

          <button
            onClick={onClose}
            className="rounded-xl p-2 text-gray-500 hover:bg-gray-100"
          >
            <X size={21} />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Status */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-5">
            <div>
              <p className="mb-2 text-xs text-gray-500">
                Order Status
              </p>
              <OrderStatusBadge status={order.status} />
            </div>

            <div>
              <p className="mb-2 text-xs text-gray-500">
                Payment Status
              </p>
              <PaymentStatusBadge status={order.paymentStatus} />
            </div>
          </div>

          {/* Customer */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <h3 className="mb-4 font-semibold text-gray-900">
              Customer Information
            </h3>

            <p className="mb-3 font-semibold text-gray-900">
              {order.customer.name}
            </p>

            <div className="space-y-3 text-sm text-gray-600">
              <p className="flex items-center gap-2">
                <Phone size={16} />
                {order.customer.phone}
              </p>

              <p className="flex items-center gap-2">
                <Mail size={16} />
                {order.customer.email || "Not provided"}
              </p>

              <p className="flex items-start gap-2">
                <MapPin size={16} className="mt-0.5 shrink-0" />
                {order.customer.address}, {order.customer.city},{" "}
                {order.customer.province}, Pakistan
              </p>
            </div>
          </div>

          {/* Products */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <h3 className="mb-4 font-semibold text-gray-900">
              Ordered Products
            </h3>

            <div className="space-y-4">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3"
                >
                  <img
                    src={item.image}
                    alt={item.name}
                    className="h-14 w-14 rounded-xl border border-gray-100 object-cover"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-gray-900">
                      {item.name}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      SKU: {item.sku} · Qty: {item.quantity}
                    </p>
                  </div>

                  <p className="text-sm font-semibold text-gray-900">
                    Rs. {(item.price * item.quantity).toLocaleString("en-PK")}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-5 space-y-3 border-t border-gray-100 pt-4 text-sm">
              <div className="flex justify-between text-gray-500">
                <span>Subtotal</span>
                <span>Rs. {order.subtotal.toLocaleString("en-PK")}</span>
              </div>

              <div className="flex justify-between text-gray-500">
                <span>Shipping</span>
                <span>Rs. {order.shippingCost.toLocaleString("en-PK")}</span>
              </div>

              <div className="flex justify-between text-gray-500">
                <span>Discount</span>
                <span>- Rs. {order.discount.toLocaleString("en-PK")}</span>
              </div>

              <div className="flex justify-between border-t border-gray-100 pt-3 text-base font-bold text-gray-900">
                <span>Total</span>
                <span>Rs. {order.total.toLocaleString("en-PK")}</span>
              </div>
            </div>
          </div>

          {/* Payment */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <h3 className="mb-4 font-semibold text-gray-900">
              Payment Information
            </h3>

            <div className="flex justify-between gap-3 text-sm">
              <span className="text-gray-500">Payment method</span>
              <span className="font-medium text-gray-900">
                {order.paymentMethod}
              </span>
            </div>

            <div className="mt-3 flex justify-between gap-3 text-sm">
              <span className="text-gray-500">Payment status</span>
              <PaymentStatusBadge status={order.paymentStatus} />
            </div>
          </div>

          {/* Shipping */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <h3 className="mb-4 flex items-center gap-2 font-semibold text-gray-900">
              <Truck size={18} />
              Shipping Information
            </h3>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-gray-500">Courier</span>
                <span className="font-medium text-gray-900">
                  {order.courier || "Not assigned"}
                </span>
              </div>

              <div className="flex justify-between gap-3">
                <span className="text-gray-500">Tracking number</span>
                <span className="font-medium text-gray-900">
                  {order.trackingNumber || "Not available"}
                </span>
              </div>

              <div className="flex justify-between gap-3">
                <span className="text-gray-500">Shipping status</span>
                <span className="font-medium text-gray-900">
                  {order.shippingStatus}
                </span>
              </div>
            </div>
          </div>

          {/* Notes */}
          {order.notes && (
            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <h3 className="mb-2 font-semibold text-gray-900">
                Order Notes
              </h3>
              <p className="text-sm text-gray-600">{order.notes}</p>
            </div>
          )}

          {/* Timeline */}
          <OrderTimeline
            status={order.status}
            createdAt={order.createdAt}
            updatedAt={order.updatedAt}
          />

          {/* Update */}
          <UpdateOrderStatus
            status={order.status}
            shippingStatus={order.shippingStatus}
            onStatusChange={updateStatus}
            onShippingChange={updateShipping}
          />
        </div>
      </div>
    </div>
  );
}
