"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { ToastProvider } from "@/components/ui/Toast";
import { isApiError } from "@/lib/fetcher";

/** TanStack Query + toasts. Wraps the dashboard and admin layouts. */
export default function AppProviders({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            // Don't retry auth/validation errors; retry network/5xx once.
            retry: (count, error) => !(isApiError(error) && error.status >= 400 && error.status < 500) && count < 1,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}
