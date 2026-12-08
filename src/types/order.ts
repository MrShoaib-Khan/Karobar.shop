
export type OrderStatus =
  | "Pending"
  | "Confirmed"
  | "Processing"
  | "Ready to Ship"
  | "Shipped"
  | "Delivered"
  | "Cancelled"
  | "Returned";

export type PaymentMethod = "COD" | "Bank Transfer" | "Online";

export type PaymentStatus =
  | "Pending"
  | "Paid"
  | "Failed"
  | "Refunded";

export type ShippingStatus =
  | "Not Booked"
  | "Booked"
  | "Picked Up"
  | "In Transit"
  | "Out for Delivery"
  | "Delivered"
  | "Returned";

export interface OrderItem {
  id: string;
  productId: string;
  name: string;
  image: string;
  sku: string;
  quantity: number;
  price: number;
}

export interface Order {
  id: string;
  orderNumber: string;

  customer: {
    name: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    province: string;
  };

  items: OrderItem[];

  subtotal: number;
  shippingCost: number;
  discount: number;
  total: number;

  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;

  status: OrderStatus;
  shippingStatus: ShippingStatus;

  courier: string;
  trackingNumber: string;

  notes: string;

  createdAt: string;
  updatedAt: string;
}
