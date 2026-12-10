"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { OrderStatus } from "@/constants/orders";
import { apiGet, apiPatch, apiPost, withQuery } from "@/lib/fetcher";
import type { AuditEntryDTO, OrderDTO, OrderListDTO, OrderNoteDTO } from "@/types/order";
import type { CreateOrderInput, UpdateOrderInput } from "@/validators/orders";

export interface OrderListParams {
  status?: string;
  channel?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  from?: string;
  to?: string;
  search?: string;
  customerId?: string;
  page?: number;
  limit?: number;
}

export const orderKeys = {
  all: ["orders"] as const,
  list: (params: OrderListParams) => ["orders", "list", params] as const,
  one: (id: string) => ["orders", "one", id] as const,
  audit: (id: string) => ["orders", "audit", id] as const,
};

export function useOrders(params: OrderListParams) {
  return useQuery({
    queryKey: orderKeys.list(params),
    queryFn: () => apiGet<OrderListDTO>("/api/orders", { ...params }),
    placeholderData: keepPreviousData,
  });
}

export function useOrder(id: string) {
  return useQuery({ queryKey: orderKeys.one(id), queryFn: () => apiGet<OrderDTO>(`/api/orders/${id}`) });
}

export function useOrderAudit(id: string) {
  return useQuery({ queryKey: orderKeys.audit(id), queryFn: () => apiGet<AuditEntryDTO[]>(`/api/orders/${id}/audit`) });
}

export function exportUrl(params: OrderListParams): string {
  const { page, limit, ...filters } = params;
  void page;
  void limit;
  return withQuery("/api/orders/export", { ...filters });
}

/** Shared invalidation after any order change (lists, the order, its audit log, customers). */
function useOrderUpdated() {
  const qc = useQueryClient();
  return (order: OrderDTO) => {
    qc.setQueryData(orderKeys.one(order.id), order);
    void qc.invalidateQueries({ queryKey: ["orders", "list"] });
    void qc.invalidateQueries({ queryKey: orderKeys.audit(order.id) });
    void qc.invalidateQueries({ queryKey: ["customers"] });
    // The order's panels: a cancel cancels the booking and refunds, a delivery records the cash.
    for (const key of ["shipping", "payments", "returns"]) void qc.invalidateQueries({ queryKey: [key] });
  };
}

export function useCreateOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateOrderInput) => apiPost<OrderDTO>("/api/orders", body),
    onSuccess: (order) => {
      qc.setQueryData(orderKeys.one(order.id), order);
      void qc.invalidateQueries({ queryKey: ["orders", "list"] });
      void qc.invalidateQueries({ queryKey: ["customers"] });
    },
  });
}

export function useUpdateOrder(id: string) {
  const onDone = useOrderUpdated();
  return useMutation({ mutationFn: (body: UpdateOrderInput) => apiPatch<OrderDTO>(`/api/orders/${id}`, body), onSuccess: onDone });
}

export function useTransitionOrder(id: string) {
  const onDone = useOrderUpdated();
  return useMutation({
    mutationFn: (body: { to: OrderStatus; note?: string; reason?: string }) => apiPost<OrderDTO>(`/api/orders/${id}/status`, body),
    onSuccess: onDone,
  });
}

export function useCancelOrder(id: string) {
  const onDone = useOrderUpdated();
  return useMutation({
    mutationFn: (body: { reason?: string; acceptRto?: boolean }) => apiPost<OrderDTO>(`/api/orders/${id}/cancel`, body),
    onSuccess: onDone,
  });
}

export function useAddNote(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (text: string) => apiPost<OrderNoteDTO>(`/api/orders/${id}/notes`, { text }),
    onSuccess: (note) => {
      qc.setQueryData<OrderDTO>(orderKeys.one(id), (old) => (old ? { ...old, notes: [...old.notes, note] } : old));
      void qc.invalidateQueries({ queryKey: orderKeys.audit(id) });
    },
  });
}
