/**
 * Payloads of `/api/payments/*`, `/api/ledger/*` and `/api/pay/*`. Ids are strings, dates ISO
 * strings, money integer PKR.
 */
import type { Courier } from "@/constants/couriers";
import type { LedgerDirection, LedgerEntryType, LedgerStatus } from "@/constants/ledger";
import type { PaymentMethod, PaymentRecordStatus, PaymentStatus } from "@/constants/payments";
import type { RemittanceLineResult } from "@/models/CodRemittance";

export interface WalletSettingsDTO {
  enabled: boolean;
  accountTitle: string | null;
  accountNumber: string | null;
  useGateway: boolean;
}

export interface PaymentSettingsDTO {
  cod: { enabled: boolean };
  jazzcash: WalletSettingsDTO;
  easypaisa: WalletSettingsDTO;
  bankTransfer: { enabled: boolean; bankName: string | null; accountTitle: string | null; iban: string | null; accountNumber: string | null };
  card: { enabled: boolean };
  instructions: string | null;
  /** What the platform can do right now (env), so the form can explain missing options. */
  gateways: { jazzcash: "live" | "test" | "off"; easypaisa: "live" | "test" | "off"; card: boolean };
}

export interface PaymentDTO {
  id: string;
  orderId: string;
  orderNumber: string | null;
  customerName: string | null;
  method: PaymentMethod;
  provider: string;
  /** Approved / received amount (for proofs waiting review: what the customer entered). */
  amount: number;
  claimedAmount: number | null;
  /** What was due when the payment started. */
  expectedAmount: number;
  status: PaymentRecordStatus;
  reference: string | null;
  senderName: string | null;
  proofUrl: string | null;
  gatewayTxnId: string | null;
  rejectionReason: string | null;
  verifiedAt: string | null;
  verifiedBy: string | null;
  createdAt: string;
  /** Current order money (proof review: amount entered vs due). */
  order?: { total: number; amountPaid: number; due: number; paymentStatus: PaymentStatus } | null;
}

export interface PaymentListDTO {
  items: PaymentDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: { submitted: number };
}

export interface OrderPaymentsDTO {
  orderId: string;
  orderNumber: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  total: number;
  amountPaid: number;
  amountRefunded: number;
  due: number;
  overpaidBy: number;
  payments: PaymentDTO[];
  payUrl: string;
  messages: { share: string; requestRemaining: string | null };
  /**
   * Cash on delivery collected by a courier: what the courier still owes the seller for this
   * order (the customer has already paid — see services/payments/cod.ts). Null when none.
   */
  courierCash: { courierName: string; amount: number; outstanding: number; dueAt: string | null; overdue: boolean } | null;
}

export interface RecordPaymentResultDTO {
  payment: PaymentDTO;
  paymentStatus: PaymentStatus;
  amountPaid: number;
  due: number;
  overpaidBy: number;
}

// ---------------------------------------------------------------------------
// Ledger
// ---------------------------------------------------------------------------

export interface LedgerEntryDTO {
  id: string;
  type: LedgerEntryType;
  direction: LedgerDirection;
  amount: number;
  status: LedgerStatus;
  orderId: string | null;
  orderNumber: string | null;
  courier: Courier | null;
  trackingNumber: string | null;
  reference: string | null;
  description: string | null;
  occurredAt: string;
  dueAt: string | null;
  settledAt: string | null;
  /** cod_expected: paid so far / still outstanding. */
  settledAmount: number;
  outstanding: number;
  overdue: boolean;
}

export interface LedgerListDTO {
  items: LedgerEntryDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface LedgerSummaryDTO {
  from: string;
  to: string;
  codExpected: number;
  codReceived: number;
  codOutstanding: number;
  codOverdue: number;
  prepaidReceived: number;
  refunds: number;
  shippingCharges: number;
  returnCharges: number;
  weightAdjustments: number;
  platformFees: number;
  claims: number;
  adjustments: number;
  /** Money in (received) and out (charges, refunds, fees). */
  totalIn: number;
  totalOut: number;
  /** totalIn − totalOut. */
  netPayable: number;
  payouts: number;
  /** netPayable − payouts. */
  balance: number;
}

export interface CodCourierGroupDTO {
  courier: Courier | null;
  courierName: string;
  payoutCycleDays: number | null;
  parcels: number;
  outstanding: number;
  overdueParcels: number;
  overdueAmount: number;
  nextDueAt: string | null;
}

export interface CodCollectionsDTO {
  totals: { parcels: number; outstanding: number; overdueParcels: number; overdueAmount: number };
  couriers: CodCourierGroupDTO[];
  items: LedgerEntryDTO[];
  openIssues: number;
}

export interface RemittanceLineDTO {
  id: string;
  result: RemittanceLineResult;
  trackingNumber: string | null;
  orderId: string | null;
  orderNumber: string | null;
  ledgerEntryId: string | null;
  expected: number;
  received: number;
  difference: number;
  resolved: boolean;
  resolution: string | null;
}

export interface RemittancePreviewDTO {
  courier: Courier;
  remittedAt: string;
  lines: RemittanceLineDTO[];
  totals: { received: number; expected: number; matched: number; short: number; over: number; extra: number; missing: number };
  /** Stated total minus the lines' total (null when no total was given). */
  totalDifference: number | null;
  csvErrors: { row: number; message: string }[];
}

export interface RemittanceDTO extends RemittancePreviewDTO {
  id: string;
  amount: number;
  reference: string | null;
  source: "manual" | "csv";
  openIssues: number;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Public pay page
// ---------------------------------------------------------------------------

export type PayPageState = "payable" | "paid" | "cancelled" | "expired";

export interface PayMethodDTO {
  method: "bank_transfer" | "jazzcash" | "easypaisa" | "stripe";
  /** manual = send money + upload a screenshot; online = gateway checkout. */
  kind: "manual" | "online";
  label: string;
  accountTitle?: string | null;
  accountNumber?: string | null;
  bankName?: string | null;
  iban?: string | null;
  /** The online option runs on the test gateway (development). */
  test?: boolean;
}

export interface PublicPayDTO {
  state: PayPageState;
  shop: { name: string; logoUrl: string | null; phone: string | null };
  order: {
    number: string;
    placedAt: string;
    customerFirstName: string;
    items: { name: string; quantity: number; lineTotal: number; imageUrl: string | null }[];
    subtotal: number;
    shippingFee: number;
    discount: number;
    codFee: number;
    total: number;
    amountPaid: number;
    amountDue: number;
    cashOnDelivery: boolean;
  };
  methods: PayMethodDTO[];
  instructions: string | null;
  proofs: { amount: number; method: PaymentMethod; status: "checking" | "approved" | "rejected"; submittedAt: string; rejectionReason: string | null }[];
  /** Upload limit not reached and the order can still be paid. */
  canUpload: boolean;
  /** The order's public tracking page (same token). */
  trackUrl: string;
}

export interface CheckoutStartDTO {
  redirectUrl?: string;
  formPost?: { action: string; fields: Record<string, string> };
}
