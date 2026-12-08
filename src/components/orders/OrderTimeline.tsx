
import {
  CheckCircle2,
  Circle,
  Package,
  Truck,
  ShoppingBag,
} from "lucide-react";

import type { OrderStatus } from "@/types/order";

interface OrderTimelineProps {
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
}

const steps = [
  { name: "Order Placed", status: "Pending", icon: ShoppingBag },
  { name: "Confirmed", status: "Confirmed", icon: CheckCircle2 },
  { name: "Processing", status: "Processing", icon: Package },
  { name: "Ready to Ship", status: "Ready to Ship", icon: Package },
  { name: "Shipped", status: "Shipped", icon: Truck },
  { name: "Delivered", status: "Delivered", icon: CheckCircle2 },
];

export default function OrderTimeline({
  status,
  createdAt,
  updatedAt,
}: OrderTimelineProps) {
  const currentIndex = steps.findIndex(
    (step) => step.status === status
  );

  const cancelled = status === "Cancelled";
  const returned = status === "Returned";

  return (
    <div className="rounded-2xl border border-gray-200 p-5">
      <h3 className="mb-5 font-semibold text-gray-900">
        Order Timeline
      </h3>

      <div className="space-y-5">
        {steps.map((step, index) => {
          const completed =
            !cancelled &&
            !returned &&
            index <= currentIndex;

          const Icon = completed ? step.icon : Circle;

          return (
            <div key={step.name} className="flex gap-3">
              <div className="flex flex-col items-center">
                <div
                  className={`rounded-full p-2 ${
                    completed
                      ? "bg-green-50 text-green-600"
                      : "bg-gray-100 text-gray-400"
                  }`}
                >
                  <Icon size={17} />
                </div>

                {index !== steps.length - 1 && (
                  <div
                    className={`mt-2 h-6 w-px ${
                      completed && index < currentIndex
                        ? "bg-green-300"
                        : "bg-gray-200"
                    }`}
                  />
                )}
              </div>

              <div className="pt-1">
                <p
                  className={`text-sm font-medium ${
                    completed ? "text-gray-900" : "text-gray-400"
                  }`}
                >
                  {step.name}
                </p>

                {index === 0 && (
                  <p className="mt-1 text-xs text-gray-400">
                    {new Date(createdAt).toLocaleString("en-PK")}
                  </p>
                )}

                {completed && index === currentIndex && (
                  <p className="mt-1 text-xs text-green-600">
                    Current status · Updated{" "}
                    {new Date(updatedAt).toLocaleDateString("en-PK")}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {(cancelled || returned) && (
        <div className="mt-5 rounded-xl bg-red-50 p-3">
          <p className="text-sm font-semibold text-red-700">
            {cancelled ? "Order Cancelled" : "Order Returned"}
          </p>
          <p className="mt-1 text-xs text-red-600">
            This order has entered a terminal order status.
          </p>
        </div>
      )}
    </div>
  );
}
