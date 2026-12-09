import { cn } from "@/lib/cn";

export function initials(name?: string | null): string {
  if (!name) return "…";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export function UserAvatar({ name, logoUrl, className }: { name?: string | null; logoUrl?: string | null; className?: string }) {
  if (logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logoUrl} alt="" className={cn("h-10 w-10 shrink-0 rounded-full object-cover", className)} />;
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-orange-200 to-orange-400 text-sm font-bold text-emerald-950",
        className
      )}
    >
      {initials(name)}
    </span>
  );
}
