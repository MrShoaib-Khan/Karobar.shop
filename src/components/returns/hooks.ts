"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiGet, apiPost, apiPut, apiUpload } from "@/lib/fetcher";
import type { OrderDTO } from "@/types/order";
import type { ClaimDTO, OrderReturnsDTO, RefundDTO, ReturnDetailDTO, ReturnListDTO, ReturnPolicyDTO, RiskDTO } from "@/types/returns";
import type { ApproveReturnInput, CreateClaimInput, CreateRefundInput, PartialCancelInput, ReturnPolicyInput } from "@/validators/returns";

export const returnKeys = {
  all: ["returns"] as const,
  list: (params: Record<string, unknown>) => ["returns", "list", params] as const,
  one: (id: string) => ["returns", "one", id] as const,
  order: (orderId: string) => ["returns", "order", orderId] as const,
  refunds: (params: Record<string, unknown>) => ["returns", "refunds", params] as const,
  claims: (params: Record<string, unknown>) => ["returns", "claims", params] as const,
  policy: ["returns", "policy"] as const,
  risk: (customerId: string) => ["returns", "risk", customerId] as const,
};

interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** After any change: refresh every returns query plus the orders / customers that show money or risk. */
export function useReturnsChanged() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: returnKeys.all });
    void qc.invalidateQueries({ queryKey: ["orders"] });
    void qc.invalidateQueries({ queryKey: ["customers"] });
    // Refunds change the order's payment; cancellations cancel the courier booking.
    void qc.invalidateQueries({ queryKey: ["payments"] });
    void qc.invalidateQueries({ queryKey: ["shipping"] });
  };
}

export function useReturnList(params: { tab: string; page?: number; search?: string }, enabled = true) {
  return useQuery({ queryKey: returnKeys.list(params), queryFn: () => apiGet<ReturnListDTO>("/api/returns", { ...params }), placeholderData: keepPreviousData, enabled });
}

export function useReturn(id: string) {
  return useQuery({ queryKey: returnKeys.one(id), queryFn: () => apiGet<ReturnDetailDTO>(`/api/returns/${id}`) });
}

export function useOrderReturns(orderId: string) {
  return useQuery({ queryKey: returnKeys.order(orderId), queryFn: () => apiGet<OrderReturnsDTO>(`/api/returns/order/${orderId}`) });
}

export function useRefunds(params: { status?: string; page?: number }) {
  return useQuery({ queryKey: returnKeys.refunds(params), queryFn: () => apiGet<Paged<RefundDTO>>("/api/refunds", { ...params }), placeholderData: keepPreviousData });
}

export function useClaims(params: { status?: string; orderId?: string }) {
  return useQuery({ queryKey: returnKeys.claims(params), queryFn: () => apiGet<ClaimDTO[]>("/api/returns/claims", { ...params }) });
}

export function usePolicy() {
  return useQuery({ queryKey: returnKeys.policy, queryFn: () => apiGet<ReturnPolicyDTO>("/api/return-policy") });
}

export function useCustomerRisk(customerId: string) {
  return useQuery({ queryKey: returnKeys.risk(customerId), queryFn: () => apiGet<RiskDTO>(`/api/risk/customers/${customerId}`) });
}

function useAction<TBody, TResult>(fn: (body: TBody) => Promise<TResult>) {
  const changed = useReturnsChanged();
  return useMutation({ mutationFn: fn, onSuccess: changed });
}

export const useSavePolicy = () => useAction((body: ReturnPolicyInput) => apiPut<ReturnPolicyDTO>("/api/return-policy", body));
export const useApprove = (id: string) => useAction((body: ApproveReturnInput) => apiPost<ReturnDetailDTO>(`/api/returns/${id}/approve`, body));
export const useReject = (id: string) => useAction((body: { reason: string }) => apiPost<ReturnDetailDTO>(`/api/returns/${id}/reject`, body));
export const useAskInfo = (id: string) => useAction((body: { question: string }) => apiPost<ReturnDetailDTO>(`/api/returns/${id}/request-info`, body));
export const useReceive = (id: string) => useAction((body: { action: "restock" | "write_off"; note?: string }) => apiPost<ReturnDetailDTO>(`/api/returns/${id}/receive`, body));
export const useEscalate = (id: string) => useAction((body: { reason: string }) => apiPost<ReturnDetailDTO>(`/api/returns/${id}/escalate`, body));
export const useCreateRefund = () => useAction((body: CreateRefundInput) => apiPost<RefundDTO>("/api/refunds", body));
export const useCompleteRefund = () => useAction(({ id, reference }: { id: string; reference: string }) => apiPost<RefundDTO>(`/api/refunds/${id}/complete`, { reference }));
export const useFailRefund = () => useAction(({ id, reason }: { id: string; reason: string }) => apiPost<RefundDTO>(`/api/refunds/${id}/fail`, { reason }));
export const useCreateClaim = () => useAction((body: CreateClaimInput) => apiPost<ClaimDTO>("/api/returns/claims", body));
export const useFileClaim = () => useAction(({ id, courierReference }: { id: string; courierReference: string }) => apiPost<ClaimDTO>(`/api/returns/claims/${id}/file`, { courierReference }));
export const useResolveClaim = () =>
  useAction(({ id, ...body }: { id: string; outcome: "reimbursed" | "rejected"; amount?: number; reason?: string }) => apiPost<ClaimDTO>(`/api/returns/claims/${id}/resolve`, body));
export const usePartialCancel = (orderId: string) =>
  useAction((body: PartialCancelInput) => apiPost<{ order: OrderDTO; refund: RefundDTO | null; reducedBy: number }>(`/api/returns/order/${orderId}/partial-cancel`, body));
export const useMarkFake = (orderId: string) => useAction((body: { fake: boolean; block?: boolean; reason?: string }) => apiPost<RiskDTO>(`/api/returns/order/${orderId}/fake`, body));

export function uploadEvidence(files: File[]) {
  const form = new FormData();
  for (const f of files) form.append("files", f);
  return apiUpload<{ id: string; url: string }[]>("/api/returns/uploads", form);
}
