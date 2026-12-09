
"use client";

import { useMemo, useState } from "react";

import OrdersHeader from "@/components/orders/OrdersHeader";
import OrdersStats from "@/components/orders/OrdersStats";
import OrdersTabs, {
  type OrderTab,
} from "@/components/orders/OrdersTabs";
import OrdersFilters from "@/components/orders/OrdersFilters";
import OrdersTable from "@/components/orders/OrdersTable";
import OrderDetails from "@/components/orders/OrderDetails";
import OrdersPagination from "@/components/orders/OrdersPagination";

import type { Order } from "@/types/order";

const initialOrders: Order[] = [
  {
    id: "1",
    orderNumber: "KRB-1001",
    customer: {
      name: "Ali Ahmed",
      email: "ali@example.com",
      phone: "03001234567",
      address: "House 12, Street 5",
      city: "Peshawar",
      province: "Khyber Pakhtunkhwa",
    },
    items: [
      {
        id: "i1",
        productId: "p1",
        name: "Classic Sneakers",
        image: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=200",
        sku: "PRD-001",
        quantity: 2,
        price: 3500,
      },
    ],
    subtotal: 7000,
    shippingCost: 200,
    discount: 0,
    total: 7200,
    paymentMethod: "COD",
    paymentStatus: "Pending",
    status: "Pending",
    shippingStatus: "Not Booked",
    courier: "",
    trackingNumber: "",
    notes: "Please call before delivery.",
    createdAt: "2026-12-01T10:30:00.000Z",
    updatedAt: "2026-12-01T10:30:00.000Z",
  },
  {
    id: "2",
    orderNumber: "KRB-1002",
    customer: {
      name: "Sara Khan",
      email: "sara@example.com",
      phone: "03111234567",
      address: "Block B, Gulberg",
      city: "Lahore",
      province: "Punjab",
    },
    items: [
      {
        id: "i2",
        productId: "p2",
        name: "Leather Backpack",
        image: "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=200",
        sku: "PRD-002",
        quantity: 1,
        price: 4200,
      },
    ],
    subtotal: 4200,
    shippingCost: 250,
    discount: 200,
    total: 4250,
    paymentMethod: "Online",
    paymentStatus: "Paid",
    status: "Processing",
    shippingStatus: "Not Booked",
    courier: "",
    trackingNumber: "",
    notes: "",
    createdAt: "2026-12-02T09:15:00.000Z",
    updatedAt: "2026-12-02T11:00:00.000Z",
  },
  {
    id: "3",
    orderNumber: "KRB-1003",
    customer: {
      name: "Usman Malik",
      email: "usman@example.com",
      phone: "03221234567",
      address: "Model Town",
      city: "Islamabad",
      province: "Islamabad Capital Territory",
    },
    items: [
      {
        id: "i3",
        productId: "p3",
        name: "Classic Watch",
        image: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=200",
        sku: "PRD-003",
        quantity: 1,
        price: 2800,
      },
    ],
    subtotal: 2800,
    shippingCost: 200,
    discount: 0,
    total: 3000,
    paymentMethod: "COD",
    paymentStatus: "Pending",
    status: "Shipped",
    shippingStatus: "In Transit",
    courier: "TCS",
    trackingNumber: "TCS123456789",
    notes: "Handle with care.",
    createdAt: "2026-12-02T12:00:00.000Z",
    updatedAt: "2026-12-03T08:00:00.000Z",
  },
  {
    id: "4",
    orderNumber: "KRB-1004",
    customer: {
      name: "Fatima Noor",
      email: "fatima@example.com",
      phone: "03331234567",
      address: "Satellite Town",
      city: "Rawalpindi",
      province: "Punjab",
    },
    items: [
      {
        id: "i4",
        productId: "p4",
        name: "Wireless Headphones",
        image: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=200",
        sku: "PRD-004",
        quantity: 1,
        price: 5500,
      },
    ],
    subtotal: 5500,
    shippingCost: 200,
    discount: 500,
    total: 5200,
    paymentMethod: "Bank Transfer",
    paymentStatus: "Paid",
    status: "Delivered",
    shippingStatus: "Delivered",
    courier: "Leopards",
    trackingNumber: "LEO987654321",
    notes: "",
    createdAt: "2026-11-30T14:00:00.000Z",
    updatedAt: "2026-12-03T15:00:00.000Z",
  },
  {
    id: "5",
    orderNumber: "KRB-1005",
    customer: {
      name: "Ahmed Raza",
      email: "ahmed@example.com",
      phone: "03441234567",
      address: "University Road",
      city: "Karachi",
      province: "Sindh",
    },
    items: [
      {
        id: "i5",
        productId: "p5",
        name: "Cotton T-Shirt",
        image: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=200",
        sku: "PRD-005",
        quantity: 3,
        price: 1200,
      },
    ],
    subtotal: 3600,
    shippingCost: 250,
    discount: 0,
    total: 3850,
    paymentMethod: "COD",
    paymentStatus: "Pending",
    status: "Confirmed",
    shippingStatus: "Not Booked",
    courier: "",
    trackingNumber: "",
    notes: "",
    createdAt: "2026-12-03T08:00:00.000Z",
    updatedAt: "2026-12-03T09:00:00.000Z",
  },
];

const ITEMS_PER_PAGE = 5;

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>(initialOrders);

  const [activeTab, setActiveTab] = useState<OrderTab>("All");
  const [search, setSearch] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("All");

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [currentPage, setCurrentPage] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const searchText = search.toLowerCase();

      const matchesSearch =
        order.orderNumber.toLowerCase().includes(searchText) ||
        order.customer.name.toLowerCase().includes(searchText) ||
        order.customer.phone.includes(search);

      const matchesTab =
        activeTab === "All" || order.status === activeTab;

      const matchesPayment =
        paymentMethod === "All" ||
        order.paymentMethod === paymentMethod;

      const orderDate = order.createdAt.slice(0, 10);

      const matchesStart =
        !startDate || orderDate >= startDate;

      const matchesEnd =
        !endDate || orderDate <= endDate;

      return (
        matchesSearch &&
        matchesTab &&
        matchesPayment &&
        matchesStart &&
        matchesEnd
      );
    });
  }, [
    orders,
    search,
    activeTab,
    paymentMethod,
    startDate,
    endDate,
  ]);

  const totalPages = Math.ceil(
    filteredOrders.length / ITEMS_PER_PAGE
  );

  const paginatedOrders = filteredOrders.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const handleUpdateOrder = (
    id: string,
    changes: Partial<Order>
  ) => {
    setOrders((previous) =>
      previous.map((order) =>
        order.id === id
          ? { ...order, ...changes }
          : order
      )
    );

    setSelectedOrder((previous) =>
      previous?.id === id
        ? { ...previous, ...changes }
        : previous
    );
  };

  const handleExport = () => {
    const headers = [
      "Order Number",
      "Customer",
      "Phone",
      "City",
      "Total",
      "Payment Method",
      "Payment Status",
      "Order Status",
      "Created At",
    ];

    const rows = filteredOrders.map((order) => [
      order.orderNumber,
      order.customer.name,
      order.customer.phone,
      order.customer.city,
      order.total,
      order.paymentMethod,
      order.paymentStatus,
      order.status,
      order.createdAt,
    ]);

    const escapeCSV = (value: string | number) =>
      `"${String(value).replace(/"/g, '""')}"`;

    const csv = [
      headers,
      ...rows,
    ]
      .map((row) => row.map(escapeCSV).join(","))
      .join("\r\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "karobar-orders.csv";
    link.click();

    URL.revokeObjectURL(url);
  };

  const handleCreateOrder = () => {
    alert(
      "Connect this button to your Create Order form or order creation API."
    );
  };

  const resetPage = () => setCurrentPage(1);

  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-[1600px] space-y-6">

        <OrdersHeader
          onExport={handleExport}
          onCreateOrder={handleCreateOrder}
        />

        <OrdersStats orders={orders} />

        <div className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
          <OrdersTabs
            activeTab={activeTab}
            orders={orders}
            onChange={(tab) => {
              setActiveTab(tab);
              resetPage();
            }}
          />

          <div className="mt-5">
            <OrdersFilters
              search={search}
              setSearch={(value: string) => {
                setSearch(value);
                resetPage();
              }}
              paymentMethod={paymentMethod}
              setPaymentMethod={(value: string) => {
                setPaymentMethod(value);
                resetPage();
              }}
              startDate={startDate}
              setStartDate={(value: string) => {
                setStartDate(value);
                resetPage();
              }}
              endDate={endDate}
              setEndDate={(value: string) => {
                setEndDate(value);
                resetPage();
              }}
            />
          </div>

          <div className="mt-5">
            <p className="mb-4 text-sm text-gray-500">
              Showing {filteredOrders.length} orders
            </p>

            <OrdersTable
              orders={paginatedOrders}
              onView={setSelectedOrder}
            />
          </div>

          <div className="mt-5">
            <OrdersPagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
            />
          </div>
        </div>
      </div>

      <OrderDetails
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onUpdate={handleUpdateOrder}
      />
    </div>
  );
}
