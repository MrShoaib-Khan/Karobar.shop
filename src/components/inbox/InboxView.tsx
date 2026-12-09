"use client";

import { MessagesSquare } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

import { EmptyState } from "@/components/ui";
import { cn } from "@/lib/cn";

import { useChannels } from "../channels/hooks";

import ConversationList, { type InboxFilter } from "./ConversationList";
import SimulatorModal from "./SimulatorModal";
import Thread from "./Thread";

const FILTERS: InboxFilter[] = ["all", "attention", "unread"];

/**
 * Two panes on desktop (list + thread). On phones the list and the thread are separate screens:
 * `?c=<id>` opens a chat, the back button returns to the list.
 */
export default function InboxView() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const channels = useChannels();
  const [simulating, setSimulating] = useState(false);

  const selected = sp.get("c");
  const filterParam = sp.get("filter") as InboxFilter | null;
  const filter = filterParam && FILTERS.includes(filterParam) ? filterParam : "all";
  const channel = sp.get("channel") ?? "";
  const search = sp.get("search") ?? "";

  const go = useCallback(
    (patch: Record<string, string>, mode: "push" | "replace") => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      const qs = next.toString();
      const url = qs ? `${pathname}?${qs}` : pathname;
      if (mode === "push") router.push(url, { scroll: false });
      else router.replace(url, { scroll: false });
    },
    [sp, pathname, router]
  );

  const canSimulate = Boolean(channels.data?.setup.simulatorEnabled && channels.data.channels.some((c) => c.isDemo && c.status !== "disconnected"));

  return (
    <>
      <div
        className={cn(
          "-mx-3 -mb-10 -mt-4 flex h-[calc(100dvh-4rem)] overflow-hidden bg-white sm:-mx-5",
          "lg:mx-0 lg:-mb-4 lg:mt-0 lg:h-[calc(100dvh-7rem)] lg:rounded-2xl lg:border lg:border-slate-200/80 lg:shadow-card"
        )}
      >
        <aside className={cn("min-h-0 w-full flex-col border-slate-200 lg:flex lg:w-[340px] lg:shrink-0 lg:border-r xl:w-[380px]", selected ? "hidden" : "flex")}>
          <ConversationList
            selectedId={selected}
            filter={filter}
            channel={channel}
            search={search}
            onFilter={(patch) => go(patch as Record<string, string>, "replace")}
            onSelect={(id) => go({ c: id }, selected ? "replace" : "push")}
            onSimulate={canSimulate ? () => setSimulating(true) : undefined}
          />
        </aside>
        <section className={cn("min-h-0 min-w-0 flex-1 flex-col", selected ? "flex" : "hidden lg:flex")}>
          {selected ? (
            <Thread key={selected} id={selected} onBack={() => go({ c: "" }, "replace")} />
          ) : (
            <div className="flex flex-1 items-center justify-center bg-[#f6f8fb]">
              <EmptyState icon={MessagesSquare} title="Pick a chat" description="Choose a conversation on the left to read and reply." />
            </div>
          )}
        </section>
      </div>
      {simulating && channels.data && (
        <SimulatorModal open onClose={() => setSimulating(false)} channels={channels.data.channels} onSent={(id) => go({ c: id }, selected ? "replace" : "push")} />
      )}
    </>
  );
}
