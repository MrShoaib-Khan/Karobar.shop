
"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  Download,
  MoreHorizontal,
  Search,
  Smartphone,
  Wallet,
  XCircle,
} from "lucide-react";

const paymentMethods = [
  {
    name: "Cash on Delivery",
    description: "Pay when your order arrives",
    icon: Banknote,
    color: "bg-emerald-50 text-emerald-600",
    status: "Active",
    transactions: 842,
    amount: "Rs. 425,000",
  },
  {
    name: "JazzCash",
    description: "Mobile wallet payments",
    icon: Smartphone,
    color: "bg-orange-50 text-orange-600",
    status: "Active",
    transactions: 324,
    amount: "Rs. 185,000",
  },
  {
    name: "Easypaisa",
    description: "Digital wallet payments",
    icon: Wallet,
    color: "bg-green-50 text-green-700",
    status: "Active",
    transactions: 218,
    amount: "Rs. 126,000",
  },
  {
    name: "Bank Transfer",
    description: "Direct bank payments",
    icon: Building2,
    color: "bg-blue-50 text-blue-600",
    status: "Inactive",
    transactions: 96,
    amount: "Rs. 85,000",
  },
];

const transactions = [
  {
    id: "PAY-2026-001",
    customer: "Ali Ahmed",
    initials: "AA",
    avatar: "bg-blue-100 text-blue-700",
    method: "Cash on Delivery",
    amount: 12500,
    date: "07 Nov 2026",
    status: "Completed",
  },
  {
    id: "PAY-2026-002",
    customer: "Fatima Khan",
    initials: "FK",
    avatar: "bg-pink-100 text-pink-700",
    method: "JazzCash",
    amount: 18500,
    date: "07 Nov 2026",
    status: "Pending",
  },
  {
    id: "PAY-2026-003",
    customer: "Usman Malik",
    initials: "UM",
    avatar: "bg-purple-100 text-purple-700",
    method: "Easypaisa",
    amount: 8900,
    date: "06 Nov 2026",
    status: "Completed",
  },
  {
    id: "PAY-2026-004",
    customer: "Ayesha Noor",
    initials: "AN",
    avatar: "bg-orange-100 text-orange-700",
    method: "Bank Transfer",
    amount: 14500,
    date: "06 Nov 2026",
    status: "Failed",
  },
  {
    id: "PAY-2026-005",
    customer: "Hamza Raza",
    initials: "HR",
    avatar: "bg-emerald-100 text-emerald-700",
    method: "Cash on Delivery",
    amount: 7200,
    date: "05 Nov 2026",
    status: "Completed",
  },
];

const statusStyles: Record<string, string> = {
  Completed: "bg-emerald-50 text-emerald-700",
  Pending: "bg-amber-50 text-amber-700",
  Failed: "bg-red-50 text-red-700",
};

export default function PaymentMethods() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [methods, setMethods] = useState(paymentMethods);

  const filteredTransactions = useMemo(() => {
    return transactions.filter((transaction) => {
      const matchesSearch =
        transaction.id.toLowerCase().includes(search.toLowerCase()) ||
        transaction.customer.toLowerCase().includes(search.toLowerCase()) ||
        transaction.method.toLowerCase().includes(search.toLowerCase());

      const matchesFilter =
        filter === "All" || transaction.status === filter;

      return matchesSearch && matchesFilter;
    });
  }, [search, filter]);

  const toggleMethod = (name: string) => {
    setMethods((current) =>
      current.map((method) =>
        method.name === name
          ? {
              ...method,
              status: method.status === "Active" ? "Inactive" : "Active",
            }
          : method
      )
    );
  };

  const formatPrice = (amount: number) =>
    `Rs. ${amount.toLocaleString("en-PK")}`;

  return (
    <section className="space-y-6">
      {/* Page heading */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CreditCard size={21} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Payment Methods
              </h2>
              <p className="text-xs text-slate-500">
                Manage payment options and track transactions
              </p>
            </div>
          </div>
        </div>

        <button className="flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm shadow-emerald-200 transition hover:bg-emerald-700">
          <CreditCard size={15} />
          Add Payment Method
        </button>
      </div>

      {/* Statistics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            title: "Total Payments",
            value: "1,480",
            change: "+12.8%",
            icon: CreditCard,
            color: "bg-emerald-50 text-emerald-600",
          },
          {
            title: "Total Revenue",
            value: "Rs. 821K",
            change: "+18.5%",
            icon: ArrowDownLeft,
            color: "bg-blue-50 text-blue-600",
          },
          {
            title: "Pending Payments",
            value: "24",
            change: "Needs attention",
            icon: Clock,
            color: "bg-amber-50 text-amber-600",
          },
          {
            title: "Failed Payments",
            value: "08",
            change: "0.5% of payments",
            icon: XCircle,
            color: "bg-red-50 text-red-600",
          },
        ].map((stat) => {
          const Icon = stat.icon;

          return (
            <div
              key={stat.title}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">
                  {stat.title}
                </p>
                <div className={`rounded-xl p-2.5 ${stat.color}`}>
                  <Icon size={19} />
                </div>
              </div>
              <h3 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
                {stat.value}
              </h3>
              <p className="mt-1 text-[11px] font-medium text-emerald-600">
                {stat.change}
              </p>
            </div>
          );
        })}
      </div>

      {/* Payment methods */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-2 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-bold text-slate-900">
              Available Payment Options
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Configure how customers pay for their orders
            </p>
          </div>
          <span className="w-fit rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            {methods.filter((m) => m.status === "Active").length} Active
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2">
          {methods.map((method) => {
            const Icon = method.icon;
            const active = method.status === "Active";

            return (
              <div
                key={method.name}
                className="rounded-xl border border-slate-200 p-4 transition hover:border-emerald-200 hover:shadow-sm"
              >
                <div className="flex items-start justify-between">
                  <div className={`rounded-xl p-3 ${method.color}`}>
                    <Icon size={22} />
                  </div>

                  <button
                    onClick={() => toggleMethod(method.name)}
                    aria-label={`Toggle ${method.name}`}
                    className={`relative h-6 w-11 rounded-full transition ${
                      active ? "bg-emerald-500" : "bg-slate-200"
                    }`}
                  >
                    <span
                      className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all ${
                        active ? "left-6" : "left-1"
                      }`}
                    />
                  </button>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    {method.name}
                  </h4>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                      active
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {method.status}
                  </span>
                </div>

                <p className="mt-1 text-xs text-slate-400">
                  {method.description}
                </p>

                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3">
                  <div>
                    <p className="text-[11px] text-slate-400">Transactions</p>
                    <p className="mt-1 text-sm font-bold text-slate-800">
                      {method.transactions}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Volume</p>
                    <p className="mt-1 text-sm font-bold text-slate-800">
                      {method.amount}
                    </p>
                  </div>
                </div>

                <button className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 py-2 text-xs font-semibold text-slate-600 transition hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700">
                  Configure Method
                  <ArrowUpRight size={13} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Transaction history */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-bold text-slate-900">
              Recent Transactions
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Monitor incoming and completed payments
            </p>
          </div>

          <button className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50">
            <Download size={14} />
            Export
          </button>
        </div>

        {/* Search and filters */}
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-xs">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search transaction or customer..."
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {["All", "Completed", "Pending", "Failed"].map((item) => (
              <button
                key={item}
                onClick={() => setFilter(item)}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  filter === item
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[750px] text-left">
            <thead>
              <tr className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="px-5 py-4 font-semibold">Transaction</th>
                <th className="px-5 py-4 font-semibold">Customer</th>
                <th className="px-5 py-4 font-semibold">Payment Method</th>
                <th className="px-5 py-4 font-semibold">Date</th>
                <th className="px-5 py-4 font-semibold">Amount</th>
                <th className="px-5 py-4 font-semibold">Status</th>
                <th className="px-5 py-4 text-right font-semibold">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {filteredTransactions.map((transaction) => (
                <tr
                  key={transaction.id}
                  className="transition hover:bg-emerald-50/30"
                >
                  <td className="px-5 py-4">
                    <p className="text-xs font-bold text-emerald-700">
                      {transaction.id}
                    </p>
                  </td>

                  <td className="px-5 py-4">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold ${transaction.avatar}`}
                      >
                        {transaction.initials}
                      </div>
                      <span className="text-xs font-semibold text-slate-800">
                        {transaction.customer}
                      </span>
                    </div>
                  </td>

                  <td className="px-5 py-4 text-xs text-slate-600">
                    {transaction.method}
                  </td>

                  <td className="px-5 py-4 text-xs text-slate-500">
                    {transaction.date}
                  </td>

                  <td className="px-5 py-4 text-sm font-bold text-slate-900">
                    {formatPrice(transaction.amount)}
                  </td>

                  <td className="px-5 py-4">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusStyles[transaction.status]}`}
                    >
                      {transaction.status === "Completed" ? (
                        <CheckCircle2 size={12} />
                      ) : transaction.status === "Pending" ? (
                        <Clock size={12} />
                      ) : (
                        <XCircle size={12} />
                      )}
                      {transaction.status}
                    </span>
                  </td>

                  <td className="px-5 py-4 text-right">
                    <button
                      title="More options"
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <MoreHorizontal size={17} />
                    </button>
                  </td>
                </tr>
              ))}

              {filteredTransactions.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center">
                    <CreditCard
                      size={28}
                      className="mx-auto mb-2 text-slate-300"
                    />
                    <p className="text-sm font-semibold text-slate-600">
                      No transactions found
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Try another search or payment status.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-100 px-5 py-4">
          <p className="text-xs text-slate-400">
            Showing {filteredTransactions.length} of {transactions.length} demo transactions
          </p>
        </div>
      </div>
    </section>
  );
}
