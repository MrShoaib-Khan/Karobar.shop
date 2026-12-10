"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiGet, apiPost, apiPut, withQuery } from "@/lib/fetcher";
import type {
  CodCollectionsDTO,
  LedgerListDTO,
  LedgerSummaryDTO,
  OrderPaymentsDTO,
  PaymentDTO,
  PaymentListDTO,
  PaymentSettingsDTO,
  RecordPaymentResultDTO,
  RemittanceDTO,
  RemittancePreviewDTO,
} from "@/types/payments";
import type { MarkPaidInput, PaymentSettingsInput } from "@/validators/payments";

export const paymentKeys = {
  all: ["payments"] as const,
  settings: ["payments", "settings"] as const,
  list: (params: Record<string, unknown>) => ["payments", "list", params] as const,
  order: (orderId: string) => ["payments", "order", orderId] as const,
  summary: (range: { from?: string; to?: string }) => ["payments", "summary", range] as const,
  cod: ["payments", "cod"] as const,
  ledger: (params: Record<string, unknown>) => ["payments", "ledger", params] as const,
  remittances: (params: Record<string, unknown>) => ["payments", "remittances", params] as const,
};

/** Everything money-related may have changed: payments, ledger and the order screens. */
function useMoneyChanged() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: paymentKeys.all });
    void qc.invalidateQueries({ queryKey: ["orders"] });
    // Refund limits (returns) and the parcel's cash to collect (shipping) follow payments.
    void qc.invalidateQueries({ queryKey: ["returns"] });
    void qc.invalidateQueries({ queryKey: ["shipping"] });
  };
}

export function usePaymentSettings() {
  return useQuery({ queryKey: paymentKeys.settings, queryFn: () => apiGet<PaymentSettingsDTO>("/api/payments/settings") });
}

export function useSavePaymentSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PaymentSettingsInput) => apiPut<PaymentSettingsDTO>("/api/payments/settings", body),
    onSuccess: (data) => qc.setQueryData(paymentKeys.settings, data),
  });
}

export function usePayments(params: { status?: string; page?: number; limit?: number }) {
  return useQuery({ queryKey: paymentKeys.list(params), queryFn: () => apiGet<PaymentListDTO>("/api/payments", params), placeholderData: keepPreviousData });
}

export function useOrderPayments(orderId: string) {
  return useQuery({ queryKey: paymentKeys.order(orderId), queryFn: () => apiGet<OrderPaymentsDTO>(`/api/payments/orders/${orderId}`) });
}

export function useApprovePayment() {
  const done = useMoneyChanged();
  return useMutation({
    mutationFn: ({ id, amount }: { id: string; amount?: number }) => apiPost<RecordPaymentResultDTO>(`/api/payments/${id}/approve`, amount ? { amount } : {}),
    onSuccess: done,
  });
}

export function useRejectPayment() {
  const done = useMoneyChanged();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => apiPost<PaymentDTO>(`/api/payments/${id}/reject`, { reason }),
    onSuccess: done,
  });
}

export function useMarkPaid(orderId: string) {
  const done = useMoneyChanged();
  return useMutation({
    mutationFn: (body: MarkPaidInput) => apiPost<RecordPaymentResultDTO>(`/api/payments/orders/${orderId}`, body),
    onSuccess: done,
  });
}

export function useLedgerSummary(range: { from?: string; to?: string }) {
  return useQuery({ queryKey: paymentKeys.summary(range), queryFn: () => apiGet<LedgerSummaryDTO>("/api/ledger/summary", range), placeholderData: keepPreviousData });
}

export function useCodCollections() {
  return useQuery({ queryKey: paymentKeys.cod, queryFn: () => apiGet<CodCollectionsDTO>("/api/ledger/cod") });
}

export interface LedgerParams {
  type?: string;
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export function useLedger(params: LedgerParams) {
  return useQuery({ queryKey: paymentKeys.ledger({ ...params }), queryFn: () => apiGet<LedgerListDTO>("/api/ledger", { ...params }), placeholderData: keepPreviousData });
}

export function ledgerExportUrl(params: LedgerParams): string {
  const { page, limit, ...filters } = params;
  void page;
  void limit;
  return withQuery("/api/ledger/export", { ...filters });
}

export function useRemittances(params: { open?: boolean; page?: number }) {
  return useQuery({
    queryKey: paymentKeys.remittances(params),
    queryFn: () => apiGet<{ items: RemittanceDTO[]; total: number; page: number; limit: number; totalPages: number }>("/api/ledger/remittances", { open: params.open ? 1 : undefined, page: params.page }),
  });
}

export type RemittanceBody = { courier: string; remittedAt: string; reference?: string; amount?: number; lines?: { ledgerEntryId: string; amount: number }[]; csv?: string };

export function usePreviewRemittance() {
  return useMutation({ mutationFn: (body: RemittanceBody) => apiPost<RemittancePreviewDTO>("/api/ledger/remittances/preview", body) });
}

export function useRecordRemittance() {
  const done = useMoneyChanged();
  return useMutation({ mutationFn: (body: RemittanceBody) => apiPost<RemittanceDTO>("/api/ledger/remittances", body), onSuccess: done });
}

export function useResolveLine() {
  const done = useMoneyChanged();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; lineId: string; resolution: string; writeOff: boolean }) => apiPost<RemittanceDTO>(`/api/ledger/remittances/${id}/resolve`, body),
    onSuccess: done,
  });
}
