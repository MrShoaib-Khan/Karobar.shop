
"use client";

import { useMemo, useState } from "react";

import CustomersHeader from "@/components/customers/CustomersHeader";
import CustomersStats from "@/components/customers/CustomersStats";
import CustomersAnalytics from "@/components/customers/CustomersAnalytics";
import CustomersFilters from "@/components/customers/CustomersFilters";
import CustomersTable from "@/components/customers/CustomersTable";
import CustomerModal from "@/components/customers/CustomerModal";
import CustomerDetails from "@/components/customers/CustomerDetails";
import CustomersPagination from "@/components/customers/CustomersPagination";

import type {
  Customer,
  CustomerFormData,
} from "@/types/customer";

const initialCustomers: Customer[] = [
  {
    id: "1",
    customerNumber: "CUS-1001",
    name: "Ali Ahmed",
    email: "ali@example.com",
    phone: "03001234567",
    address: "House 12, Street 5",
    city: "Peshawar",
    province: "Khyber Pakhtunkhwa",
    status: "Active",
    segment: "VIP",
    totalOrders: 18,
    totalSpent: 85000,
    averageOrderValue: 4722,
    lastOrderAt: "2026-12-02T10:00:00.000Z",
    createdAt: "2026-08-10T10:00:00.000Z",
    notes: "Prefers WhatsApp communication.",
    orders: [
      {
        id: "o1",
        orderNumber: "KRB-1001",
        date: "2026-12-02",
        total: 7200,
        status: "Delivered",
        paymentMethod: "COD",
      },
      {
        id: "o2",
        orderNumber: "KRB-0980",
        date: "2026-11-15",
        total: 12500,
        status: "Delivered",
        paymentMethod: "Online",
      },
    ],
  },
  {
    id: "2",
    customerNumber: "CUS-1002",
    name: "Sara Khan",
    email: "sara@example.com",
    phone: "03111234567",
    address: "Block B, Gulberg",
    city: "Lahore",
    province: "Punjab",
    status: "Active",
    segment: "Regular",
    totalOrders: 7,
    totalSpent: 32000,
    averageOrderValue: 4571,
    lastOrderAt: "2026-12-01T10:00:00.000Z",
    createdAt: "2026-09-12T10:00:00.000Z",
    notes: "Interested in new arrivals.",
    orders: [
      {
        id: "o3",
        orderNumber: "KRB-1002",
        date: "2026-12-01",
        total: 4250,
        status: "Processing",
        paymentMethod: "Online",
      },
    ],
  },
  {
    id: "3",
    customerNumber: "CUS-1003",
    name: "Usman Malik",
    email: "usman@example.com",
    phone: "03221234567",
    address: "Model Town",
    city: "Islamabad",
    province: "Islamabad Capital Territory",
    status: "Active",
    segment: "New",
    totalOrders: 1,
    totalSpent: 3000,
    averageOrderValue: 3000,
    lastOrderAt: "2026-12-03T10:00:00.000Z",
    createdAt: "2026-11-25T10:00:00.000Z",
    notes: "",
    orders: [
      {
        id: "o4",
        orderNumber: "KRB-1003",
        date: "2026-12-03",
        total: 3000,
        status: "Shipped",
        paymentMethod: "COD",
      },
    ],
  },
  {
    id: "4",
    customerNumber: "CUS-1004",
    name: "Fatima Noor",
    email: "fatima@example.com",
    phone: "03331234567",
    address: "Satellite Town",
    city: "Rawalpindi",
    province: "Punjab",
    status: "Active",
    segment: "VIP",
    totalOrders: 24,
    totalSpent: 125000,
    averageOrderValue: 5208,
    lastOrderAt: "2026-12-03T10:00:00.000Z",
    createdAt: "2026-07-05T10:00:00.000Z",
    notes: "Frequent buyer. Provide priority support.",
    orders: [
      {
        id: "o5",
        orderNumber: "KRB-1004",
        date: "2026-12-03",
        total: 5200,
        status: "Delivered",
        paymentMethod: "Bank Transfer",
      },
    ],
  },
  {
    id: "5",
    customerNumber: "CUS-1005",
    name: "Ahmed Raza",
    email: "ahmed@example.com",
    phone: "03441234567",
    address: "University Road",
    city: "Karachi",
    province: "Sindh",
    status: "Inactive",
    segment: "At Risk",
    totalOrders: 3,
    totalSpent: 11500,
    averageOrderValue: 3833,
    lastOrderAt: "2026-09-15T10:00:00.000Z",
    createdAt: "2026-06-15T10:00:00.000Z",
    notes: "Has not ordered recently.",
    orders: [
      {
        id: "o6",
        orderNumber: "KRB-0950",
        date: "2026-09-15",
        total: 3850,
        status: "Delivered",
        paymentMethod: "COD",
      },
    ],
  },
  {
    id: "6",
    customerNumber: "CUS-1006",
    name: "Ayesha Siddiqui",
    email: "ayesha@example.com",
    phone: "03051234567",
    address: "DHA Phase 5",
    city: "Lahore",
    province: "Punjab",
    status: "Active",
    segment: "Regular",
    totalOrders: 5,
    totalSpent: 24000,
    averageOrderValue: 4800,
    lastOrderAt: "2026-11-28T10:00:00.000Z",
    createdAt: "2026-10-02T10:00:00.000Z",
    notes: "",
    orders: [],
  },
];

const ITEMS_PER_PAGE = 5;

export default function CustomersPage() {
  const [customers, setCustomers] =
    useState<Customer[]>(initialCustomers);

  const [search, setSearch] = useState("");
  const [city, setCity] = useState("All");
  const [status, setStatus] = useState("All");
  const [segment, setSegment] = useState("All");

  const [currentPage, setCurrentPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] =
    useState<Customer | null>(null);

  const [viewCustomer, setViewCustomer] =
    useState<Customer | null>(null);

  const cities = useMemo(
    () => [...new Set(customers.map((customer) => customer.city))].sort(),
    [customers]
  );

  const filteredCustomers = useMemo(() => {
    return customers.filter((customer) => {
      const query = search.toLowerCase();

      const matchesSearch =
        customer.name.toLowerCase().includes(query) ||
        customer.email.toLowerCase().includes(query) ||
        customer.phone.includes(search) ||
        customer.customerNumber.toLowerCase().includes(query);

      const matchesCity =
        city === "All" || customer.city === city;

      const matchesStatus =
        status === "All" || customer.status === status;

      const matchesSegment =
        segment === "All" || customer.segment === segment;

      return (
        matchesSearch &&
        matchesCity &&
        matchesStatus &&
        matchesSegment
      );
    });
  }, [customers, search, city, status, segment]);

  const totalPages = Math.ceil(
    filteredCustomers.length / ITEMS_PER_PAGE
  );

  const paginatedCustomers = filteredCustomers.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const handleAddCustomer = () => {
    setSelectedCustomer(null);
    setModalOpen(true);
  };

  const handleEditCustomer = (customer: Customer) => {
    setViewCustomer(null);
    setSelectedCustomer(customer);
    setModalOpen(true);
  };

  const handleSaveCustomer = (data: CustomerFormData) => {
    if (selectedCustomer) {
      setCustomers((previous) =>
        previous.map((customer) =>
          customer.id === selectedCustomer.id
            ? { ...customer, ...data }
            : customer
        )
      );

      setViewCustomer((previous) =>
        previous?.id === selectedCustomer.id
          ? { ...previous, ...data }
          : previous
      );
    } else {
      const newCustomer: Customer = {
        ...data,
        id: crypto.randomUUID(),
        customerNumber: `CUS-${Date.now().toString().slice(-8)}`,
        status: "Active",
        segment: "New",
        totalOrders: 0,
        totalSpent: 0,
        averageOrderValue: 0,
        lastOrderAt: null,
        createdAt: new Date().toISOString(),
        orders: [],
      };

      setCustomers((previous) => [
        newCustomer,
        ...previous,
      ]);

      setCurrentPage(1);
    }

    setModalOpen(false);
    setSelectedCustomer(null);
  };

  const handleDeleteCustomer = (customer: Customer) => {
    const confirmed = window.confirm(
      `Delete customer ${customer.name}? This demo removes the customer from the local list.`
    );

    if (!confirmed) return;

    setCustomers((previous) =>
      previous.filter((item) => item.id !== customer.id)
    );

    if (viewCustomer?.id === customer.id) {
      setViewCustomer(null);
    }

    if (selectedCustomer?.id === customer.id) {
      setSelectedCustomer(null);
      setModalOpen(false);
    }

    setCurrentPage(1);
  };

  const handleUpdateNotes = (id: string, notes: string) => {
    setCustomers((previous) =>
      previous.map((customer) =>
        customer.id === id ? { ...customer, notes } : customer
      )
    );

    setViewCustomer((previous) =>
      previous?.id === id ? { ...previous, notes } : previous
    );
  };

  const handleExport = () => {
    const headers = [
      "Customer ID",
      "Name",
      "Email",
      "Phone",
      "City",
      "Province",
      "Total Orders",
      "Total Spent",
      "Status",
      "Segment",
    ];

    const escapeCSV = (value: string | number) =>
      `"${String(value).replace(/"/g, '""')}"`;

    const rows = filteredCustomers.map((customer) => [
      customer.customerNumber,
      customer.name,
      customer.email,
      customer.phone,
      customer.city,
      customer.province,
      customer.totalOrders,
      customer.totalSpent,
      customer.status,
      customer.segment,
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map(escapeCSV).join(","))
      .join("\r\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "karobar-customers.csv";
    link.click();

    URL.revokeObjectURL(url);
  };

  const resetPage = () => setCurrentPage(1);

  return (
    <div className="min-h-screen bg-[#f8fafc] p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-[1600px] space-y-6">

        {/* Page Header */}
        <CustomersHeader
          onAddCustomer={handleAddCustomer}
          onExport={handleExport}
        />

        {/* Statistics */}
        <CustomersStats customers={customers} />

        {/* Analytics */}
        <CustomersAnalytics customers={customers} />

        {/* Customer Management */}
        <div className="space-y-5 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">

          <div>
            <h2 className="text-lg font-bold text-gray-900">
              Customer Management
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Search, organize and manage your customer database.
            </p>
          </div>

          {/* Filters */}
          <CustomersFilters
            search={search}
            setSearch={(value: string) => {
              setSearch(value);
              resetPage();
            }}
            city={city}
            setCity={(value: string) => {
              setCity(value);
              resetPage();
            }}
            status={status}
            setStatus={(value: string) => {
              setStatus(value);
              resetPage();
            }}
            segment={segment}
            setSegment={(value: string) => {
              setSegment(value);
              resetPage();
            }}
            cities={cities}
          />

          {/* Table */}
          <CustomersTable
            customers={paginatedCustomers}
            onView={setViewCustomer}
            onEdit={handleEditCustomer}
            onDelete={handleDeleteCustomer}
          />

          {/* Pagination */}
          <CustomersPagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
          />
        </div>
      </div>

      {/* Add / Edit Modal */}
      <CustomerModal
        open={modalOpen}
        customer={selectedCustomer}
        onClose={() => {
          setModalOpen(false);
          setSelectedCustomer(null);
        }}
        onSave={handleSaveCustomer}
      />

      {/* Customer Profile Drawer */}
      <CustomerDetails
        customer={viewCustomer}
        onClose={() => setViewCustomer(null)}
        onEdit={handleEditCustomer}
        onUpdateNotes={handleUpdateNotes}
      />
    </div>
  );
}
