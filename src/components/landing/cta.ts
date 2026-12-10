import { cn } from "@/lib/cn";

/** Big call-to-action buttons for the public pages (no conflicting utilities: `cn` doesn't merge). */
const base =
  "inline-flex h-[52px] select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl px-7 text-base font-semibold transition duration-150 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";

const kinds = {
  primary: "bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-md shadow-emerald-700/20 hover:brightness-105 active:brightness-95",
  secondary: "border border-slate-200 bg-white text-slate-800 shadow-sm hover:border-emerald-300 hover:bg-emerald-50/60 hover:text-emerald-800",
  light: "bg-white text-emerald-800 shadow-sm hover:bg-emerald-50",
  glass: "border border-white/30 bg-white/10 text-white hover:border-white/50 hover:bg-white/15",
} as const;

export function cta(kind: keyof typeof kinds, extra?: string) {
  return cn(base, kinds[kind], extra);
}
