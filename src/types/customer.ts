
export type CustomerStatus = "Active" | "Inactive";

export type CustomerSegment =
  | "VIP"
  | "Regular"
  | "New"
  | "At Risk";

export interface CustomerOrder {
  id: string;
  orderNumber: string;
  date: string;
  total: number;
  status: string;
  paymentMethod: string;
}

export interface Customer {
  id: string;
  customerNumber: string;

  name: string;
  email: string;
  phone: string;

  address: string;
  city: string;
  province: string;

  status: CustomerStatus;
  segment: CustomerSegment;

  totalOrders: number;
  totalSpent: number;
  averageOrderValue: number;

  lastOrderAt: string | null;
  createdAt: string;

  notes: string;
  orders: CustomerOrder[];
}

export type CustomerFormData = Omit<
  Customer,
  | "id"
  | "customerNumber"
  | "status"
  | "segment"
  | "totalOrders"
  | "totalSpent"
  | "averageOrderValue"
  | "lastOrderAt"
  | "createdAt"
  | "orders"
>;
