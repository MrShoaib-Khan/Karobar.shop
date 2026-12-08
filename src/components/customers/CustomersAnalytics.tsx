
"use client";

import { TrendingUp, Users, Crown } from "lucide-react";
import type { Customer } from "@/types/customer";
import { useEffect, useState } from "react";

interface CustomersAnalyticsProps {
  customers: Customer[];
}

export default function CustomersAnalytics({
  customers,
}: CustomersAnalyticsProps) {
  const [currentDate, setCurrentDate] = useState<Date | null>(null);

  useEffect(() => {
    setCurrentDate(new Date());
  }, []);

  const segments = [
    {
      name: "VIP Customers",
      key: "VIP",
      color: "bg-amber-500",
    },
    {
      name: "Regular Customers",
      key: "Regular",
      color: "bg-indigo-500",
    },
    {
      name: "New Customers",
      key: "New",
      color: "bg-blue-500",
    },
    {
      name: "At Risk",
      key: "At Risk",
      color: "bg-red-400",
    },
  ] as const;

  const total = customers.length || 1;

  const monthlyData = Array.from({ length: 6 }, (_, index) => {
    if (!currentDate) {
      return { label: "", count: 0 };
    }

    const date = new Date(
      currentDate.getFullYear(),
      currentDate.getMonth() - (5 - index),
      1
    );

    return {
      label: date.toLocaleDateString("en", {
        month: "short",
      }),

      count: customers.filter((customer) => {
        const created = new Date(customer.createdAt);

        return (
          created.getMonth() === date.getMonth() &&
          created.getFullYear() === date.getFullYear()
        );
      }).length,
    };
  });

  const maxCount = Math.max(
    ...monthlyData.map((item) => item.count),
    1
  );

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      {/* Customer Growth */}
      <div className="rounded-2xl border border-gray-200 bg-white p-5 xl:col-span-2">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-gray-900">
              Customer Growth
            </h3>
            <p className="mt-1 text-xs text-gray-500">
              New customers over the last 6 months
            </p>
          </div>

          <div className="rounded-xl bg-green-50 p-2.5 text-green-600">
            <TrendingUp size={20} />
          </div>
        </div>

        <div className="mt-8 flex h-44 items-end justify-around gap-3 border-b border-gray-100">
          {monthlyData.map((item, index) => (
            <div
              key={`${item.label}-${index}`}
              className="flex h-full flex-1 flex-col items-center justify-end gap-2"
            >
              <span className="text-xs font-semibold text-gray-600">
                {item.count}
              </span>

              <div
                className="w-full max-w-12 rounded-t-lg bg-indigo-500 transition-all hover:bg-indigo-600"
                style={{
                  height: `${Math.max(
                    (item.count / maxCount) * 100,
                    3
                  )}%`,
                }}
              />

              <span className="text-xs text-gray-400">
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Customer Segments */}
      <div className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-gray-900">
              Customer Segments
            </h3>
            <p className="mt-1 text-xs text-gray-500">
              Customer distribution
            </p>
          </div>

          <Users size={20} className="text-indigo-600" />
        </div>

        <div className="mt-6 space-y-5">
          {segments.map((segment) => {
            const count = customers.filter(
              (customer) => customer.segment === segment.key
            ).length;

            const percentage = (count / total) * 100;

            return (
              <div key={segment.key}>
                <div className="mb-2 flex justify-between text-sm">
                  <span className="text-gray-600">
                    {segment.name}
                  </span>

                  <span className="font-semibold text-gray-900">
                    {count}
                  </span>
                </div>

                <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                  <div
                    className={`h-full rounded-full ${segment.color}`}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex items-center gap-2 rounded-xl bg-indigo-50 p-3">
          <Crown size={18} className="text-indigo-600" />
          <p className="text-xs text-indigo-700">
            Build stronger relationships with your best customers.
          </p>
        </div>
      </div>
    </div>
  );
}
