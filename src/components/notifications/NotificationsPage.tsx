"use client";

import { Bell, CheckCheck, Settings2 } from "lucide-react";

import { useUrlParams } from "@/components/orders/bits";
import { Button, ButtonLink, Card, EmptyState, ErrorState, PageHeader, Pagination, Select, SkeletonList, Tabs } from "@/components/ui";
import { GROUP_INFO, NOTIFICATION_GROUPS, type NotificationGroup } from "@/services/notifications/types";

import { useMarkAllRead, useMarkRead, useNotificationList, type NotificationDTO } from "./hooks";
import { NotificationItem } from "./NotificationItem";

type Filter = "all" | "unread";
const isGroup = (v: string): v is NotificationGroup => (NOTIFICATION_GROUPS as readonly string[]).includes(v);

/** Full notification list with All/Unread tabs, a type filter, pagination and "mark all read". */
export default function NotificationsPage() {
  const { values, page, set } = useUrlParams(["filter", "group"] as const);
  const filter: Filter = values.filter === "unread" ? "unread" : "all";
  const group = isGroup(values.group) ? values.group : undefined;
  const query = useNotificationList({ page, filter, group });
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const data = query.data;

  const open = (n: NotificationDTO) => {
    if (!n.read) markRead.mutate({ id: n.id });
  };

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Notifications"
        description="Orders, deliveries, payments, returns and stock — everything that needs you."
        actions={
          <>
            <Button variant="secondary" icon={<CheckCheck size={16} aria-hidden />} onClick={() => markAll.mutate(group)} disabled={!data?.unread} loading={markAll.isPending}>
              Mark all read
            </Button>
            <ButtonLink href="/dashboard/settings?tab=notifications" variant="ghost" icon={<Settings2 size={16} aria-hidden />}>
              Email settings
            </ButtonLink>
          </>
        }
      />
      <Card>
        <div className="space-y-3 px-4 pt-2 sm:px-5">
          <Tabs<Filter>
            items={[
              { value: "all", label: "All" },
              { value: "unread", label: "Unread", count: data?.unread },
            ]}
            value={filter}
            onChange={(v) => set({ filter: v === "all" ? undefined : v })}
            ariaLabel="Show"
          />
          <div className="pb-3">
            <label htmlFor="notif-group" className="sr-only">
              Type
            </label>
            <Select id="notif-group" value={group ?? ""} onChange={(e) => set({ group: e.target.value || undefined })} className="sm:max-w-xs">
              <option value="">All types</option>
              {NOTIFICATION_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {GROUP_INFO[g].label}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="border-t border-slate-100">
          {query.isLoading && !data ? (
            <div className="p-4">
              <SkeletonList rows={6} />
            </div>
          ) : query.isError && !data ? (
            <ErrorState onRetry={() => void query.refetch()} />
          ) : !data?.items.length ? (
            <EmptyState
              icon={Bell}
              title={filter === "unread" ? "Nothing unread" : "No notifications yet"}
              description={filter === "unread" ? "You've seen everything. Shabash!" : "New orders, failed deliveries, payments and returns will show up here."}
            />
          ) : (
            <ul className={query.isFetching && query.isPlaceholderData ? "divide-y divide-slate-100 opacity-60" : "divide-y divide-slate-100"}>
              {data.items.map((n) => (
                <li key={n.id}>
                  <NotificationItem n={n} onOpen={open} now={query.dataUpdatedAt || 0} />
                </li>
              ))}
            </ul>
          )}
        </div>
        {data && data.total > data.limit && (
          <div className="border-t border-slate-100 px-4 py-3 sm:px-5">
            <Pagination page={data.page} totalPages={Math.ceil(data.total / data.limit)} onPageChange={(p) => set({ page: p })} />
          </div>
        )}
      </Card>
    </div>
  );
}
