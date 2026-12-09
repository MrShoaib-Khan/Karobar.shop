import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

/** Page title + one-line description + actions (actions wrap under the title on phones). */
export function PageHeader({
  title,
  description,
  actions,
  backLink,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Optional element above the title, e.g. a "← Orders" link. */
  backLink?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        {backLink && <div className="mb-1.5 text-sm">{backLink}</div>}
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 [&>a]:flex-1 [&>button]:flex-1 sm:[&>a]:flex-none sm:[&>button]:flex-none">{actions}</div>}
    </div>
  );
}
