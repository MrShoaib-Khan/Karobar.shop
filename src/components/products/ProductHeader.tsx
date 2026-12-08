
import { Plus, Package } from "lucide-react";

interface ProductHeaderProps {
  onAddProduct: () => void;
}

export default function ProductHeader({
  onAddProduct,
}: ProductHeaderProps) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="flex items-center gap-2">
          <Package className="h-6 w-6 text-indigo-600" />
          <h1 className="text-2xl font-bold text-gray-900">
            Products
          </h1>
        </div>

        <p className="mt-1 text-sm text-gray-500">
          Manage your products, inventory and pricing.
        </p>
      </div>

      <button
        onClick={onAddProduct}
        className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700"
      >
        <Plus size={18} />
        Add Product
      </button>
    </div>
  );
}
