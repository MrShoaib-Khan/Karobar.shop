import { cn } from "@/lib/cn";
import { formatDateTime } from "@/services/orders/format";

import { eventLabel } from "./format";
import type { TrackingEventDTO } from "./types";

const BAD = new Set(["failed_attempt", "ready_for_return", "returning", "returned", "lost", "cancelled"]);

/** Courier updates, newest first. */
export function TrackingTimeline({ events, limit }: { events: TrackingEventDTO[]; limit?: number }) {
  const shown = limit ? events.slice(0, limit) : events;
  if (!shown.length) return <p className="text-sm text-slate-500">No courier updates yet.</p>;
  return (
    <ol className="relative space-y-3 pl-5">
      <span className="absolute bottom-2 left-[5px] top-2 w-px bg-slate-200" aria-hidden />
      {shown.map((e, i) => (
        <li key={`${e.at}-${e.rawStatus}-${i}`} className="relative">
          <span
            className={cn(
              "absolute -left-5 top-1 h-[11px] w-[11px] rounded-full border-2 border-white ring-1",
              i === 0 ? (BAD.has(e.status) ? "bg-orange-500 ring-orange-300" : "bg-emerald-600 ring-emerald-300") : "bg-slate-300 ring-slate-200"
            )}
            aria-hidden
          />
          <p className={cn("text-sm", i === 0 ? "font-semibold text-slate-900" : "text-slate-700")}>{eventLabel(e)}</p>
          <p className="text-xs text-slate-500">
            {formatDateTime(e.at)}
            {e.location ? ` · ${e.location}` : ""}
            {e.description ? ` · ${e.description}` : ""}
          </p>
        </li>
      ))}
    </ol>
  );
}
