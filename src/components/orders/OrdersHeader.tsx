
import { Download, Plus, ShoppingBag } from "lucide-react";

interface OrdersHeaderProps {
  onExport: () => void;
  onCreateOrder: () => void;
}

export default function OrdersHeader({
  onExport,
  onCreateOrder,
}: OrdersHeaderProps) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-6 w-6 text-indigo-600" />

          <h1 className="text-2xl font-bold text-gray-900">
            Orders
          </h1>
        </div>

        <p className="mt-1 text-sm text-gray-500">
          Manage customer orders, payments and shipments.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          onClick={onExport}
          className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50"
        >
          <Download size={17} />
          Export
        </button>

        <button
          onClick={onCreateOrder}
          className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Plus size={18} />
          Create Order
        </button>
      </div>
    </div>
  );
}
