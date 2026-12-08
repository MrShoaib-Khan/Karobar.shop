
import {
  Users,
  UserPlus,
  Repeat,
  Crown,
} from "lucide-react";

import type { Customer } from "@/types/customer";
import { useEffect, useState } from "react";

interface CustomersStatsProps {
  customers: Customer[];
}

export default function CustomersStats({
  customers,
}: CustomersStatsProps) {
  const total = customers.length;

  const [currentDate, setCurrentDate] = useState<Date | null>(null);

useEffect(() => {
  setCurrentDate(new Date());
}, []);

const newCustomers = customers.filter((customer) => {
  if (!currentDate) return false;

  const created = new Date(customer.createdAt);

  const difference =
    (currentDate.getTime() - created.getTime()) /
    (1000 * 60 * 60 * 24);

  return difference <= 30 && difference >= 0;
});

  const repeatCustomers = customers.filter(
    (customer) => customer.totalOrders > 1
  ).length;

  const vipCustomers = customers.filter(
    (customer) => customer.segment === "VIP"
  ).length;

  const stats = [
    {
      title: "Total Customers",
      value: total.toLocaleString(),
      subtitle: "Registered customers",
      icon: Users,
      color: "bg-indigo-50 text-indigo-600",
    },
    {
      title: "New Customers",
      value: newCustomers.toLocaleString(),
      subtitle: "Last 30 days",
      icon: UserPlus,
      color: "bg-blue-50 text-blue-600",
    },
    {
      title: "Returning Customers",
      value: repeatCustomers.toLocaleString(),
      subtitle: "More than one order",
      icon: Repeat,
      color: "bg-green-50 text-green-600",
    },
    {
      title: "VIP Customers",
      value: vipCustomers.toLocaleString(),
      subtitle: "Your best customers",
      icon: Crown,
      color: "bg-amber-50 text-amber-600",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map((stat) => {
        const Icon = stat.icon;

        return (
          <div
            key={stat.title}
            className="rounded-2xl border border-gray-200 bg-white p-5 transition hover:shadow-md"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium text-gray-500">
                  {stat.title}
                </p>

                <h2 className="mt-3 text-3xl font-bold tracking-tight text-gray-900">
                  {stat.value}
                </h2>
              </div>

              <div className={`rounded-xl p-3 ${stat.color}`}>
                <Icon size={21} />
              </div>
            </div>

            <p className="mt-3 text-xs text-gray-400">
              {stat.subtitle}
            </p>
          </div>
        );
      })}
    </div>
  );
}
