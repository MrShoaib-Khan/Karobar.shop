
"use client";

import { useMemo, useState } from "react";

import ProductHeader from "@/components/products/ProductHeader";
import ProductStats from "@/components/products/ProductStats";
import ProductFilters from "@/components/products/ProductFilters";
import ProductTable from "@/components/products/ProductTable";
import ProductModal from "@/components/products/ProductModal";
import ProductPagination from "@/components/products/ProductPagination";

import type {
  Product,
  ProductFormData,
} from "@/types/product";

const initialProducts: Product[] = [
  {
    id: "1",
    name: "Classic Sneakers",
    sku: "PRD-001",
    category: "Footwear",
    price: 3500,
    stock: 45,
    image: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=200",
    status: "In Stock",
  },
  {
    id: "2",
    name: "Leather Backpack",
    sku: "PRD-002",
    category: "Accessories",
    price: 4200,
    stock: 8,
    image: "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=200",
    status: "Low Stock",
  },
  {
    id: "3",
    name: "Classic Watch",
    sku: "PRD-003",
    category: "Accessories",
    price: 2800,
    stock: 0,
    image: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=200",
    status: "Out of Stock",
  },
  {
    id: "4",
    name: "Wireless Headphones",
    sku: "PRD-004",
    category: "Electronics",
    price: 5500,
    stock: 32,
    image: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=200",
    status: "In Stock",
  },
  {
    id: "5",
    name: "Cotton T-Shirt",
    sku: "PRD-005",
    category: "Clothing",
    price: 1200,
    stock: 6,
    image: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=200",
    status: "Low Stock",
  },
  {
    id: "6",
    name: "Running Shoes",
    sku: "PRD-006",
    category: "Footwear",
    price: 4800,
    stock: 25,
    image: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=200",
    status: "In Stock",
  },
];

const ITEMS_PER_PAGE = 5;

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>(initialProducts);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");

  const [currentPage, setCurrentPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] =
    useState<Product | null>(null);

  const categories = useMemo(
    () => [...new Set(products.map((p) => p.category))],
    [products]
  );

  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      const matchesSearch =
        product.name.toLowerCase().includes(search.toLowerCase()) ||
        product.sku.toLowerCase().includes(search.toLowerCase());

      const matchesCategory =
        category === "All" || product.category === category;

      return matchesSearch && matchesCategory;
    });
  }, [products, search, category]);

  const totalPages = Math.ceil(
    filteredProducts.length / ITEMS_PER_PAGE
  );

  const paginatedProducts = filteredProducts.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const handleAddProduct = () => {
    setSelectedProduct(null);
    setModalOpen(true);
  };

  const handleEditProduct = (product: Product) => {
    setSelectedProduct(product);
    setModalOpen(true);
  };

  const handleSaveProduct = (data: ProductFormData) => {
    if (selectedProduct) {
      setProducts((prev) =>
        prev.map((product) =>
          product.id === selectedProduct.id
            ? {
                ...product,
                ...data,
                status:
                  data.stock === 0
                    ? "Out of Stock"
                    : data.stock <= 10
                      ? "Low Stock"
                      : "In Stock",
              }
            : product
        )
      );
    } else {
      const newProduct: Product = {
        ...data,
        id: crypto.randomUUID(),
        status:
          data.stock === 0
            ? "Out of Stock"
            : data.stock <= 10
              ? "Low Stock"
              : "In Stock",
      };

      setProducts((prev) => [newProduct, ...prev]);
      setCurrentPage(1);
    }

    setModalOpen(false);
    setSelectedProduct(null);
  };

  const handleDeleteProduct = (id: string) => {
    const confirmed = window.confirm(
      "Are you sure you want to delete this product?"
    );

    if (!confirmed) return;

    setProducts((prev) =>
      prev.filter((product) => product.id !== id)
    );
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setCurrentPage(1);
  };

  const handleCategoryChange = (value: string) => {
    setCategory(value);
    setCurrentPage(1);
  };

  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">

        {/* Header */}
        <ProductHeader onAddProduct={handleAddProduct} />

        {/* Statistics */}
        <ProductStats products={products} />

        {/* Search and Filters */}
        <ProductFilters
          search={search}
          setSearch={handleSearchChange}
          category={category}
          setCategory={handleCategoryChange}
          categories={categories}
        />

        {/* Product Table */}
        <ProductTable
          products={paginatedProducts}
          onEdit={handleEditProduct}
          onDelete={handleDeleteProduct}
        />

        {/* Pagination */}
        <ProductPagination
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={setCurrentPage}
        />

        {/* Add / Edit Modal */}
        <ProductModal
          open={modalOpen}
          product={selectedProduct}
          onClose={() => {
            setModalOpen(false);
            setSelectedProduct(null);
          }}
          onSave={handleSaveProduct}
        />

      </div>
    </div>
  );
}
