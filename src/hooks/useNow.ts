"use client";

import { useSyncExternalStore } from "react";

let clientNow: Date | null = null;
const subscribe = () => () => {};
const getSnapshot = () => (clientNow ??= new Date());
const getServerSnapshot = () => null;

/**
 * The current date on the client, `null` during server rendering / prerendering.
 * Avoids `new Date()` in render (hydration mismatches) without setState-in-effect.
 */
export function useNow(): Date | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function useCurrentYear(): number | null {
  return useNow()?.getFullYear() ?? null;
}
