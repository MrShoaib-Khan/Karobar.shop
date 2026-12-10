"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { ShipmentStatus } from "@/constants/couriers";
import { apiGet, apiPatch, apiPost, apiPut } from "@/lib/fetcher";
import type { EditShipmentInput, ShippingSettingsInput } from "@/validators/shipping";

import type { BookingContextDTO, CityOption, SellerQuoteResultDTO, ShipmentDTO, ShippingListDTO, ShippingSettingsDTO, ShippingTab } from "./types";

export const shippingKeys = {
  all: ["shipping"] as const,
  list: (p: { tab: ShippingTab; search?: string; page?: number }) => ["shipping", "list", p] as const,
  order: (orderId: string) => ["shipping", "order", orderId] as const,
  settings: ["shipping", "settings"] as const,
  cities: (q: string) => ["shipping", "cities", q] as const,
};

export interface QuoteParams {
  destinationCity: string;
  weightGrams: number;
  codAmount: number;
  fragile?: boolean;
  dimensionsCm?: { lengthCm: number; widthCm: number; heightCm: number } | null;
}

export function useShippingList(params: { tab: ShippingTab; search?: string; page?: number }) {
  return useQuery({ queryKey: shippingKeys.list(params), queryFn: () => apiGet<ShippingListDTO>("/api/shipping", { ...params, limit: 20 }), placeholderData: keepPreviousData });
}

export interface OrderShippingDTO {
  current: ShipmentDTO | null;
  history: ShipmentDTO[];
  booking: BookingContextDTO;
}

/**
 * Query options for an order's shipping panel. An empty id (e.g. a closed booking sheet on the
 * Shipping page) fetches nothing — `/api/shipping/orders/` without an id is a 404.
 */
export function orderShippingQuery(orderId: string) {
  return {
    queryKey: shippingKeys.order(orderId),
    queryFn: () => apiGet<OrderShippingDTO>(`/api/shipping/orders/${orderId}`),
    enabled: Boolean(orderId),
  };
}

export function useOrderShipping(orderId: string) {
  return useQuery(orderShippingQuery(orderId));
}

export function useQuote(params: QuoteParams | null) {
  return useQuery({
    queryKey: ["shipping", "quote", params],
    queryFn: () => apiPost<SellerQuoteResultDTO>("/api/shipping/quote", params),
    enabled: Boolean(params && params.destinationCity.trim().length >= 2 && params.weightGrams > 0),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function useCities(search: string) {
  return useQuery({ queryKey: shippingKeys.cities(search), queryFn: () => apiGet<CityOption[]>("/api/shipping/cities", { search, limit: 8 }), staleTime: 5 * 60_000, placeholderData: keepPreviousData });
}

export function useShippingSettings() {
  return useQuery({ queryKey: shippingKeys.settings, queryFn: () => apiGet<ShippingSettingsDTO>("/api/shipping/settings") });
}

/**
 * Invalidates shipping lists, order panels and orders after any shipping change — plus payments
 * and returns: a delivery records the cash, a refusal changes the customer's risk.
 */
export function useShippingChanged() {
  const qc = useQueryClient();
  return () => {
    for (const key of ["shipping", "orders", "payments", "returns", "customers"]) void qc.invalidateQueries({ queryKey: [key] });
  };
}

export function useSaveShippingSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ShippingSettingsInput) => apiPut<ShippingSettingsDTO>("/api/shipping/settings", body),
    onSuccess: (data) => {
      qc.setQueryData(shippingKeys.settings, data);
      void qc.invalidateQueries({ queryKey: ["shipping"] });
    },
  });
}

export interface BookBody {
  orderId: string;
  courier?: string;
  weightGrams?: number;
  pieces?: number;
  codAmount?: number;
  fragile?: boolean;
}

function useShippingMutation<TBody, TResult>(fn: (body: TBody) => Promise<TResult>) {
  const changed = useShippingChanged();
  return useMutation({ mutationFn: fn, onSuccess: changed });
}

export const useBook = () => useShippingMutation((body: BookBody) => apiPost<ShipmentDTO>("/api/shipping/book", body));
export const useBulkBook = () =>
  useShippingMutation((orderIds: string[]) => apiPost<{ booked: number; failed: number; results: { orderId: string; orderNumber: string | null; ok: boolean; error?: string }[] }>("/api/shipping/book/bulk", { orderIds }));
export const usePickup = () =>
  useShippingMutation((shipmentIds: string[]) => apiPost<{ requested: number; skipped: unknown[]; failed: { reason: string }[] }>("/api/shipping/pickup", { shipmentIds }));
export const useCancelShipment = () => useShippingMutation((p: { id: string; reason?: string }) => apiPost<ShipmentDTO>(`/api/shipments/${p.id}/cancel`, { reason: p.reason }));
export const useEditShipment = () => useShippingMutation((p: { id: string; body: EditShipmentInput }) => apiPatch<ShipmentDTO>(`/api/shipments/${p.id}`, p.body));
export const useReattempt = () => useShippingMutation((id: string) => apiPost<ShipmentDTO & { instructions: string | null }>(`/api/shipments/${id}/reattempt`, {}));
export const useAcceptReturn = () => useShippingMutation((id: string) => apiPost<ShipmentDTO>(`/api/shipments/${id}/accept-return`, {}));
export const useAdvance = () => useShippingMutation((p: { id: string; to?: ShipmentStatus }) => apiPost<ShipmentDTO>(`/api/shipments/${p.id}/advance`, { to: p.to }));
