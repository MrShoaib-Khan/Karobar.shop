
"use client";

import { useState } from "react";
import { X, Upload, Package } from "lucide-react";
import type { Product, ProductFormData } from "@/types/product";

interface ProductModalProps {
  open: boolean;
  product: Product | null;
  onClose: () => void;
  onSave: (data: ProductFormData) => void;
}

const initialForm: ProductFormData = {
  name: "",
  sku: "",
  category: "Electronics",
  price: 0,
  stock: 0,
  image: "",
};

export default function ProductModal({
  open,
  product,
  onClose,
  onSave,
}: ProductModalProps) {
  const [form, setForm] = useState<ProductFormData>(initialForm);

  // Reset the form whenever the modal opens or the edited product changes
  // (state adjusted during render instead of in an effect).
  const [syncedWith, setSyncedWith] = useState<{ open: boolean; product: Product | null }>({ open: false, product: null });
  if (syncedWith.open !== open || syncedWith.product !== product) {
    setSyncedWith({ open, product });
    if (open) {
      setForm(
        product
          ? {
              name: product.name,
              sku: product.sku,
              category: product.category,
              price: product.price,
              stock: product.stock,
              image: product.image,
            }
          : initialForm
      );
    }
  }

  if (!open) return null;

  const updateField = (
    field: keyof ProductFormData,
    value: string | number
  ) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (form.price < 0 || form.stock < 0) return;

    onSave(form);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <div>
            <h2 className="text-xl font-bold text-gray-900">
              {product ? "Edit Product" : "Add New Product"}
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              Enter your product details below.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-5">
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">
              Product Name
            </label>

            <input
              required
              value={form.name}
              onChange={(e) => updateField("name", e.target.value)}
              placeholder="Enter product name"
              className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700">
                SKU
              </label>

              <input
                required
                value={form.sku}
                onChange={(e) => updateField("sku", e.target.value)}
                placeholder="PRD-001"
                className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700">
                Category
              </label>

              <select
                value={form.category}
                onChange={(e) => updateField("category", e.target.value)}
                className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-500"
              >
                <option>Electronics</option>
                <option>Clothing</option>
                <option>Footwear</option>
                <option>Accessories</option>
                <option>Home & Living</option>
                <option>Beauty</option>
                <option>Other</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700">
                Price (PKR)
              </label>

              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.price}
                onChange={(e) =>
                  updateField("price", Number(e.target.value))
                }
                className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700">
                Stock Quantity
              </label>

              <input
                type="number"
                min="0"
                required
                value={form.stock}
                onChange={(e) =>
                  updateField("stock", Number(e.target.value))
                }
                className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">
              Product Image URL
            </label>

            <div className="relative">
              <Upload
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />

              <input
                type="url"
                value={form.image}
                onChange={(e) => updateField("image", e.target.value)}
                placeholder="https://example.com/product.jpg"
                className="w-full rounded-xl border border-gray-200 py-3 pl-10 pr-4 text-sm outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {form.image && (
            <div className="flex items-center gap-3 rounded-xl border border-gray-200 p-3">
              <img
                src={form.image}
                alt="Product preview"
                className="h-16 w-16 rounded-lg object-cover"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-700">
                  Image preview
                </p>
                <p className="truncate text-xs text-gray-400">
                  {form.image}
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-gray-100 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-gray-200 px-5 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Package size={17} />
              {product ? "Update Product" : "Save Product"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
