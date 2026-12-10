"use client";

import { Bell, Mail } from "lucide-react";
import Link from "next/link";

import { Card, CardBody, CardHeader, ErrorState, SkeletonText, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { GROUP_INFO, NOTIFICATION_GROUPS, type NotificationGroup } from "@/services/notifications/types";

import { useNotificationPrefs, useSaveNotificationPrefs } from "./hooks";

function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex h-11 w-14 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className={cn("relative h-6 w-11 rounded-full transition", checked ? "bg-emerald-500" : "bg-slate-300")}>
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", checked ? "left-[22px]" : "left-0.5")} />
      </span>
    </button>
  );
}

/** Settings → Notifications: in-app always on; email per group; daily digest. Saves on each toggle. */
export default function NotificationPrefsSection() {
  const toast = useToast();
  const { data, isLoading, isError, refetch } = useNotificationPrefs();
  const save = useSaveNotificationPrefs();

  const update = (body: Parameters<typeof save.mutate>[0], message: string) =>
    save.mutate(body, { onSuccess: () => toast.success(message), onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save") });

  if (isLoading)
    return (
      <Card className="p-5">
        <SkeletonText lines={6} />
      </Card>
    );
  if (isError || !data)
    return (
      <Card>
        <ErrorState onRetry={() => void refetch()} />
      </Card>
    );

  const noEmail = !data.emailAddress;
  const setGroup = (g: NotificationGroup, on: boolean) => update({ email: { [g]: on } }, `${GROUP_INFO[g].label}: email ${on ? "on" : "off"}`);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Email alerts" description="In-app notifications are always on. Choose what we also email you." />
        <CardBody className="space-y-1 pt-2">
          <div className="mb-2 flex items-start gap-3 rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
            <Mail size={17} className="mt-0.5 shrink-0 text-slate-400" aria-hidden />
            {noEmail ? (
              <span>
                Add an email address in{" "}
                <Link href="/dashboard/settings?tab=account" className="font-semibold text-emerald-700 underline">
                  Account
                </Link>{" "}
                to get email alerts.
              </span>
            ) : (
              <span>
                Emails go to <strong className="font-semibold text-slate-900">{data.emailAddress}</strong>
              </span>
            )}
          </div>
          <ul className="divide-y divide-slate-100">
            {NOTIFICATION_GROUPS.map((g) => (
              <li key={g} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">{GROUP_INFO[g].label}</p>
                  <p className="text-xs text-slate-500">{GROUP_INFO[g].description}</p>
                </div>
                <span className="hidden items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 sm:inline-flex">
                  <Bell size={11} aria-hidden /> In-app
                </span>
                <Switch checked={data.email[g]} onChange={(v) => setGroup(g, v)} label={`Email me about ${GROUP_INFO[g].label.toLowerCase()}`} disabled={noEmail || save.isPending} />
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900">Daily summary email</p>
            <p className="text-xs text-slate-500">Every morning: yesterday&apos;s sales and what needs your attention today.</p>
          </div>
          <Switch
            checked={data.dailyDigest}
            onChange={(v) => update({ dailyDigest: v }, v ? "Daily summary is on" : "Daily summary is off")}
            label="Send me a daily summary email"
            disabled={noEmail || save.isPending}
          />
        </CardBody>
      </Card>
    </div>
  );
}
