"use client";

import { X } from "lucide-react";
import { useState, type KeyboardEvent } from "react";

import { cn } from "@/lib/cn";

/** Words as removable chips. Enter or comma adds; Backspace on an empty box removes the last one. */
export function ChipsInput({
  id,
  value,
  onChange,
  placeholder,
  max = 30,
  invalid,
  ...aria
}: {
  id?: string;
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  max?: number;
  invalid?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const [draft, setDraft] = useState("");

  const add = (raw: string) => {
    const words = raw
      .split(",")
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w.length >= 2 && w.length <= 40);
    if (!words.length) return;
    onChange([...new Set([...value, ...words])].slice(0, max));
    setDraft("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(draft);
    } else if (e.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  };

  return (
    <div
      className={cn(
        "flex min-h-11 flex-wrap items-center gap-1.5 rounded-xl border bg-white px-2 py-1.5 shadow-sm transition focus-within:ring-4",
        invalid || aria["aria-invalid"] ? "border-red-400 focus-within:ring-red-500/10" : "border-slate-200 focus-within:border-emerald-500 focus-within:ring-emerald-500/10"
      )}
    >
      {value.map((word) => (
        <span key={word} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 py-1 pl-3 pr-1 text-sm font-medium text-emerald-800 ring-1 ring-inset ring-emerald-200">
          {word}
          <button type="button" onClick={() => onChange(value.filter((w) => w !== word))} className="-my-1.5 flex h-9 w-9 items-center justify-center rounded-full hover:bg-emerald-100" aria-label={`Remove ${word}`}>
            <X size={13} aria-hidden />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        onChange={(e) => (e.target.value.endsWith(",") ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={onKeyDown}
        onBlur={() => draft.trim() && add(draft)}
        placeholder={value.length >= max ? "" : placeholder}
        disabled={value.length >= max}
        aria-describedby={aria["aria-describedby"]}
        className="h-8 min-w-[8rem] flex-1 bg-transparent px-1.5 text-[15px] text-slate-900 outline-none placeholder:text-slate-400 sm:text-sm"
      />
    </div>
  );
}
