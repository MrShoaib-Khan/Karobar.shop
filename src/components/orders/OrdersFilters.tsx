
import { Search, CalendarDays } from "lucide-react";

interface OrdersFiltersProps {
  search: string;
  setSearch: (value: string) => void;
  paymentMethod: string;
  setPaymentMethod: (value: string) => void;
  startDate: string;
  setStartDate: (value: string) => void;
  endDate: string;
  setEndDate: (value: string) => void;
}

export default function OrdersFilters({
  search,
  setSearch,
  paymentMethod,
  setPaymentMethod,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
}: OrdersFiltersProps) {
  return (
    <div className="grid grid-cols-1 gap-3 rounded-2xl border border-gray-200 bg-white p-4 lg:grid-cols-4">
      <div className="relative lg:col-span-2">
        <Search
          size={18}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
        />

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search order ID, customer or phone..."
          className="w-full rounded-xl border border-gray-200 py-3 pl-10 pr-4 text-sm outline-none focus:border-indigo-500"
        />
      </div>

      <select
        value={paymentMethod}
        onChange={(e) => setPaymentMethod(e.target.value)}
        className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-500"
      >
        <option value="All">All Payment Methods</option>
        <option value="COD">Cash on Delivery</option>
        <option value="Online">Online Payment</option>
        <option value="Bank Transfer">Bank Transfer</option>
      </select>

      <div className="flex items-center gap-2">
        <CalendarDays size={18} className="shrink-0 text-gray-400" />

        <input
          type="date"
          aria-label="Start date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="min-w-0 w-full rounded-lg border border-gray-200 p-2 text-xs"
        />

        <input
          type="date"
          aria-label="End date"
          value={endDate}
          min={startDate || undefined}
          onChange={(e) => setEndDate(e.target.value)}
          className="min-w-0 w-full rounded-lg border border-gray-200 p-2 text-xs"
        />
      </div>
    </div>
  );
}
