
import {
  Users,
  Download,
  Plus,
} from "lucide-react";

interface CustomersHeaderProps {
  onAddCustomer: () => void;
  onExport: () => void;
}

export default function CustomersHeader({
  onAddCustomer,
  onExport,
}: CustomersHeaderProps) {
  return (
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div>
        <div className="flex items-center gap-2">
          <div className="rounded-xl bg-indigo-50 p-2.5 text-indigo-600">
            <Users size={22} />
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Customers
          </h1>
        </div>

        <p className="mt-2 text-sm text-gray-500">
          Manage customer relationships and understand your audience.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          onClick={onExport}
          className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
        >
          <Download size={17} />
          Export
        </button>

        <button
          onClick={onAddCustomer}
          className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
        >
          <Plus size={18} />
          Add Customer
        </button>
      </div>
    </div>
  );
}
