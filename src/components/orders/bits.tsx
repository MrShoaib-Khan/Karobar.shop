"use client";

import { Minus, Package, Plus } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, type ReactNode } from "react";

import { cn } from "@/lib/cn";

/** Reads/writes list filters in the URL (`?status=&page=&search=`) so back/refresh work. */
export function useUrlParams<K extends string>(keys: readonly K[]) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const values = Object.fromEntries(keys.map((k) => [k, sp.get(k) ?? ""])) as Record<K, string>;

  const set = useCallback(
    (patch: Partial<Record<K | "page", string | number | undefined | null>>) => {
      const next = new URLSearchParams(sp.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === null || value === "" || (key === "page" && Number(value) <= 1)) next.delete(key);
        else next.set(key, String(value));
      }
      if (!("page" in patch)) next.delete("page");
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [sp, router, pathname]
  );

  const page = Math.max(1, Number.parseInt(sp.get("page") ?? "1", 10) || 1);
  return { values, page, set };
}

/** Product image or a neutral placeholder tile. */
export function Thumb({ src, alt, size = 48, className }: { src?: string | null; alt: string; size?: number; className?: string }) {
  return (
    <span
      className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-100 bg-slate-50 text-slate-400", className)}
      style={{ width: size, height: size }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- GridFS files served by /api/files, sizes are tiny
        <img src={src} alt={alt} className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <Package size={Math.round(size * 0.42)} aria-hidden />
      )}
    </span>
  );
}

/** − 2 + stepper with 44px buttons. */
export function QtyStepper({
  value,
  onChange,
  min = 1,
  max,
  label = "Quantity",
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label?: string;
}) {
  const btn = "flex h-11 w-11 items-center justify-center text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="inline-flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" role="group" aria-label={label}>
      <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={value <= min} aria-label="Decrease quantity">
        <Minus size={16} />
      </button>
      <span className="min-w-8 text-center text-sm font-bold tabular-nums text-slate-900" aria-live="polite">
        {value}
      </span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={max !== undefined && value >= max} aria-label="Increase quantity">
        <Plus size={16} />
      </button>
    </div>
  );
}

/** Label/value row used in detail cards. */
export function Row({ label, children, strong, className }: { label: ReactNode; children: ReactNode; strong?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-start justify-between gap-4 py-1.5 text-sm", strong && "border-t border-slate-100 pt-3 text-base font-bold text-slate-900", className)}>
      <dt className={cn(strong ? "text-slate-900" : "text-slate-500")}>{label}</dt>
      <dd className={cn("min-w-0 text-right", strong ? "text-slate-900" : "font-medium text-slate-800")}>{children}</dd>
    </div>
  );
}

export const PK_CITIES = [
  "Karachi",
  "Lahore",
  "Islamabad",
  "Rawalpindi",
  "Faisalabad",
  "Multan",
  "Peshawar",
  "Quetta",
  "Hyderabad",
  "Sialkot",
  "Gujranwala",
  "Bahawalpur",
  "Sargodha",
  "Sukkur",
  "Abbottabad",
  "Mardan",
  "Sahiwal",
  "Okara",
  "Gujrat",
  "Jhelum",
];

/** `<datalist>` of major cities for city inputs. */
export function CityOptions({ id }: { id: string }) {
  return (
    <datalist id={id}>
      {PK_CITIES.map((c) => (
        <option key={c} value={c} />
      ))}
    </datalist>
  );
}
