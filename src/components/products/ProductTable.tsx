
import {
  MoreHorizontal,
  Pencil,
  Trash2,
  PackageOpen,
} from "lucide-react";

import type { Product } from "@/types/product";

interface ProductTableProps {
  products: Product[];
  onEdit: (product: Product) => void;
  onDelete: (id: string) => void;
}

export default function ProductTable({
  products,
  onEdit,
  onDelete,
}: ProductTableProps) {
  const getStatus = (stock: number) => {
    if (stock === 0) {
      return {
        label: "Out of Stock",
        style: "bg-red-50 text-red-600",
      };
    }

    if (stock <= 10) {
      return {
        label: "Low Stock",
        style: "bg-amber-50 text-amber-600",
      };
    }

    return {
      label: "In Stock",
      style: "bg-green-50 text-green-600",
    };
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <div className="flex items-center justify-between border-b border-gray-100 p-5">
        <div>
          <h2 className="font-semibold text-gray-900">
            All Products
          </h2>
          <p className="mt-1 text-xs text-gray-500">
            Manage your store inventory
          </p>
        </div>

        <MoreHorizontal className="text-gray-400" />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[850px] text-left">
          <thead className="bg-gray-50">
            <tr className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              <th className="px-5 py-4">Product</th>
              <th className="px-5 py-4">SKU</th>
              <th className="px-5 py-4">Category</th>
              <th className="px-5 py-4">Price</th>
              <th className="px-5 py-4">Stock</th>
              <th className="px-5 py-4">Status</th>
              <th className="px-5 py-4 text-right">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-gray-100">
            {products.map((product) => {
              const status = getStatus(product.stock);

              return (
                <tr
                  key={product.id}
                  className="transition hover:bg-gray-50"
                >
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <img
                        src={
                          product.image ||
                          "https://placehold.co/100x100?text=Product"
                        }
                        alt={product.name}
                        className="h-12 w-12 rounded-xl border border-gray-100 object-cover"
                      />

                      <span className="font-medium text-gray-900">
                        {product.name}
                      </span>
                    </div>
                  </td>

                  <td className="px-5 py-4 text-sm text-gray-500">
                    {product.sku}
                  </td>

                  <td className="px-5 py-4 text-sm text-gray-600">
                    {product.category}
                  </td>

                  <td className="px-5 py-4 text-sm font-semibold text-gray-900">
                    Rs. {product.price.toLocaleString("en-PK")}
                  </td>

                  <td className="px-5 py-4 text-sm text-gray-600">
                    {product.stock}
                  </td>

                  <td className="px-5 py-4">
                    <span
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold ${status.style}`}
                    >
                      {status.label}
                    </span>
                  </td>

                  <td className="px-5 py-4">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => onEdit(product)}
                        title="Edit product"
                        className="rounded-lg p-2 text-gray-500 hover:bg-indigo-50 hover:text-indigo-600"
                      >
                        <Pencil size={17} />
                      </button>

                      <button
                        onClick={() => onDelete(product.id)}
                        title="Delete product"
                        className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}

            {products.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-16 text-center">
                  <PackageOpen className="mx-auto mb-3 text-gray-400" size={35} />
                  <p className="font-medium text-gray-700">
                    No products found
                  </p>
                  <p className="mt-1 text-sm text-gray-500">
                    Try changing your search or category filter.
                  </p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
