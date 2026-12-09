"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiGet, apiPatch, apiPost } from "@/lib/fetcher";
import type { CustomerDTO, CustomerDetailDTO, CustomerListDTO } from "@/types/customer";
import type { CustomerBlockInput, CustomerCreateInput, CustomerUpdateInput } from "@/validators/customers";

export interface CustomerListParams {
  search?: string;
  segment?: string;
  status?: string;
  page?: number;
  limit?: number;
}

export const customerKeys = {
  list: (params: CustomerListParams) => ["customers", "list", params] as const,
  one: (id: string) => ["customers", "one", id] as const,
};

export function useCustomers(params: CustomerListParams) {
  return useQuery({
    queryKey: customerKeys.list(params),
    queryFn: () => apiGet<CustomerListDTO>("/api/customers", { ...params }),
    placeholderData: keepPreviousData,
  });
}

export function useCustomer(id: string) {
  return useQuery({ queryKey: customerKeys.one(id), queryFn: () => apiGet<CustomerDetailDTO>(`/api/customers/${id}`) });
}

function useCustomerSaved() {
  const qc = useQueryClient();
  return (customer: CustomerDTO) => {
    qc.setQueryData<CustomerDetailDTO>(customerKeys.one(customer.id), (old) => (old ? { ...old, customer } : old));
    void qc.invalidateQueries({ queryKey: ["customers", "list"] });
  };
}

export function useCreateCustomer() {
  const onDone = useCustomerSaved();
  return useMutation({ mutationFn: (body: CustomerCreateInput) => apiPost<CustomerDTO>("/api/customers", body), onSuccess: onDone });
}

export function useUpdateCustomer(id: string) {
  const onDone = useCustomerSaved();
  return useMutation({ mutationFn: (body: CustomerUpdateInput) => apiPatch<CustomerDTO>(`/api/customers/${id}`, body), onSuccess: onDone });
}

export function useBlockCustomer(id: string) {
  const onDone = useCustomerSaved();
  return useMutation({ mutationFn: (body: CustomerBlockInput) => apiPost<CustomerDTO>(`/api/customers/${id}/block`, body), onSuccess: onDone });
}

/** Customer by phone (new-order flow). `null` = no customer with this number yet. */
export function lookupCustomer(phone: string) {
  return apiGet<CustomerDTO | null>("/api/customers/lookup", { phone });
}
