/**
 * Order payloads returned by `/api/orders/*` and by the order service (`src/services/orders`).
 * Ids are strings, dates are ISO strings, money is integer PKR.
 */
import type { OrderChannel } from "@/constants/channels";
import type { OrderStatus } from "@/constants/orders";
import type { PaymentMethod, PaymentStatus } from "@/constants/payments";
import type { ActorType } from "@/constants/users";

export type { OrderChannel, OrderStatus, PaymentMethod, PaymentStatus };

export interface ActorDTO {
  type: ActorType;
  id: string | null;
  name?: string;
}

export interface VariantSelectionDTO {
  name: string;
  option: string;
}

export interface OrderItemDTO {
  id: string;
  productId: string;
  name: string;
  sku: string | null;
  imageUrl: string | null;
  variantSelection: VariantSelectionDTO[];
  /** Integer PKR incl. variant modifiers. */
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface AddressDTO {
  label?: string;
  name?: string;
  phone?: string;
  line1: string;
  line2?: string;
  area?: string;
  city: string;
  province?: string;
  postalCode?: string;
  landmark?: string;
}

export interface StatusHistoryDTO {
  status: OrderStatus;
  at: string;
  by: ActorDTO;
  note?: string;
}

export interface OrderNoteDTO {
  id: string;
  text: string;
  at: string;
  by: ActorDTO;
}

export interface AuditEntryDTO {
  at: string;
  actor: ActorDTO;
  action: string;
  changes?: Record<string, { from?: unknown; to?: unknown }>;
  note?: string;
}

/** Row in the orders list. */
export interface OrderSummaryDTO {
  id: string;
  orderNumber: string;
  customer: { id: string; name: string; phone: string | null };
  city: string;
  itemsCount: number;
  total: number;
  channel: OrderChannel;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  confirmBy: string | null;
  createdAt: string;
}

/** Full order (detail page, service return value). */
export interface OrderDTO extends Omit<OrderSummaryDTO, "customer" | "city" | "itemsCount"> {
  customer: { id: string; name: string; phone: string | null; email: string | null };
  items: OrderItemDTO[];
  subtotal: number;
  shippingFee: number;
  discount: number;
  codFee: number;
  currency: string;
  amountPaid: number;
  amountRefunded: number;
  shippingAddress: AddressDTO;
  customerNote: string | null;
  notes: OrderNoteDTO[];
  statusHistory: StatusHistoryDTO[];
  /** Live courier booking (Shipping), if any. */
  shipmentId: string | null;
  courier: string | null;
  trackingNumber: string | null;
  confirmedAt: string | null;
  pickedUpAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  returnInitiatedAt: string | null;
  returnedAt: string | null;
  conversationId: string | null;
  createdBy: ActorDTO;
  updatedAt: string;
  /** Status moves allowed from the current status. */
  allowedTransitions: OrderStatus[];
  /** True until the courier picks the parcel up: edit and free cancellation are possible. */
  editable: boolean;
}

/** Counts per status for the list tabs (`all` = every status), with the same non-status filters applied. */
export type OrderStatusCounts = Record<OrderStatus | "all", number>;

export interface OrderListDTO {
  items: OrderSummaryDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: OrderStatusCounts;
}
