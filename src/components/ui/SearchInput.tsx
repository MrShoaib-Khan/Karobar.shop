"use client";

import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/cn";

/**
 * Search box with a clear button. `onSearch` fires after the user stops typing (debounced).
 * Uncontrolled after mount: pass `defaultValue` (e.g. from the URL).
 */
export function SearchInput({
  defaultValue = "",
  onSearch,
  placeholder = "Search…",
  debounceMs = 300,
  className,
  ariaLabel,
}: {
  defaultValue?: string;
  onSearch: (value: string) => void;
  placeholder?: string;
  debounceMs?: number;
  className?: string;
  ariaLabel?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const onSearchRef = useRef(onSearch);
  const first = useRef(true);

  useEffect(() => {
    onSearchRef.current = onSearch;
  });

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = window.setTimeout(() => onSearchRef.current(value.trim()), debounceMs);
    return () => window.clearTimeout(t);
  }, [value, debounceMs]);

  return (
    <div className={cn("relative w-full", className)}>
      <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-11 text-[15px] text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 sm:text-sm [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => setValue("")}
          aria-label="Clear search"
          className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}
