"use client";

import { Copy } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button, Card, CardBody, CardFooter, CardHeader, TextInput, useToast } from "@/components/ui";
import { WEEKDAYS, type Weekday } from "@/constants/geo";
import { cn } from "@/lib/cn";
import { apiPut } from "@/lib/fetcher";

import { fieldErr, FormAlert } from "./formBits";
import { useSettingsMutation, type SellerSettings } from "./useSettings";

const DAY_NAMES: Record<Weekday, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

type Day = { open: string; close: string; closed: boolean };
type Week = Record<Weekday, Day>;

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="flex h-11 items-center gap-2 rounded-xl px-1 text-sm font-medium text-slate-600"
    >
      <span className={cn("relative h-6 w-11 rounded-full transition-colors", checked ? "bg-emerald-500" : "bg-slate-300")}>
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", checked ? "left-[22px]" : "left-0.5")} />
      </span>
      <span className="w-12 text-left">{checked ? "Open" : "Closed"}</span>
    </button>
  );
}

export default function HoursSection({ settings }: { settings: SellerSettings }) {
  const toast = useToast();
  const [week, setWeek] = useState<Week>(() =>
    Object.fromEntries(WEEKDAYS.map((d) => [d, settings.operatingHours?.[d] ?? { open: "09:00", close: "21:00", closed: false }])) as Week
  );
  const save = useSettingsMutation((operatingHours: Week) => apiPut<SellerSettings>("/api/settings/hours", { operatingHours }));

  const update = (day: Weekday, patch: Partial<Day>) => setWeek((w) => ({ ...w, [day]: { ...w[day], ...patch } }));
  const copyMonday = () => setWeek((w) => Object.fromEntries(WEEKDAYS.map((d) => [d, { ...w.mon }])) as Week);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(week, { onSuccess: () => toast.success("Opening hours saved") });
  };

  return (
    <Card>
      <form onSubmit={submit} noValidate>
        <CardHeader
          title="Operating hours"
          description="When you're open. Outside these hours your AI agent tells customers you're closed and when you'll reply."
          action={
            <Button variant="secondary" size="sm" icon={<Copy size={14} aria-hidden />} onClick={copyMonday}>
              Copy Monday to all
            </Button>
          }
        />
        <CardBody className="py-1">
          <ul className="divide-y divide-slate-100">
            {WEEKDAYS.map((day) => {
              const d = week[day];
              const error = fieldErr(save.error, `operatingHours.${day}.close`) ?? fieldErr(save.error, `operatingHours.${day}.open`);
              return (
                <li key={day} className="py-2.5">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="w-24 text-sm font-semibold text-slate-800">{DAY_NAMES[day]}</span>
                    <Switch checked={!d.closed} onChange={(open) => update(day, { closed: !open })} label={`${DAY_NAMES[day]} open`} />
                    {!d.closed && (
                      <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-1 sm:justify-end">
                        <TextInput
                          type="time"
                          step={900}
                          aria-label={`${DAY_NAMES[day]} opening time`}
                          value={d.open}
                          onChange={(e) => update(day, { open: e.target.value })}
                          invalid={Boolean(error)}
                          className="min-w-0 flex-1 sm:w-32 sm:flex-none"
                        />
                        <span className="text-sm text-slate-400">to</span>
                        <TextInput
                          type="time"
                          step={900}
                          aria-label={`${DAY_NAMES[day]} closing time`}
                          value={d.close}
                          onChange={(e) => update(day, { close: e.target.value })}
                          invalid={Boolean(error)}
                          className="min-w-0 flex-1 sm:w-32 sm:flex-none"
                        />
                      </div>
                    )}
                  </div>
                  {error && (
                    <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                      {error}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="pb-3">
            <FormAlert error={save.error} fields={WEEKDAYS.flatMap((d) => [`operatingHours.${d}.open`, `operatingHours.${d}.close`])} />
          </div>
        </CardBody>
        <CardFooter>
          <Button type="submit" loading={save.isPending} className="w-full sm:w-auto">
            Save hours
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
