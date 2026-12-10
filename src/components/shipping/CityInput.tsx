"use client";

import { MapPin } from "lucide-react";
import { useEffect, useId, useState } from "react";

import { TextInput } from "@/components/ui";
import { cn } from "@/lib/cn";

import { useCities } from "./hooks";

/** City box with suggestions (names and nicknames: "Pindi", "Isb", "Khi"). */
export function CityInput({
  value,
  onChange,
  id,
  placeholder = "e.g. Karachi",
  invalid,
  ...aria
}: {
  value: string;
  onChange: (city: string) => void;
  id?: string;
  placeholder?: string;
  invalid?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const listId = useId();
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [debounced, setDebounced] = useState(value);

  const [synced, setSynced] = useState(value);
  if (value !== synced) {
    // The parent changed the value (e.g. settings loaded): show it.
    setSynced(value);
    setText(value);
  }
  useEffect(() => {
    const t = setTimeout(() => setDebounced(text), 200);
    return () => clearTimeout(t);
  }, [text]);

  const query = useCities(debounced);
  const options = open ? (query.data ?? []) : [];

  const choose = (name: string) => {
    setText(name);
    onChange(name);
    setOpen(false);
  };

  return (
    <div className="relative">
      <TextInput
        id={id}
        value={text}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        invalid={invalid}
        {...aria}
        onFocus={() => setOpen(true)}
        onBlur={() =>
          setTimeout(() => {
            setOpen(false);
            if (text !== value) onChange(text);
          }, 150)
        }
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (!options.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % options.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a - 1 + options.length) % options.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            choose(options[active].name);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {options.length > 0 && (
        <ul id={listId} role="listbox" className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-pop">
          {options.map((c, i) => (
            <li
              key={c.slug}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(c.name);
              }}
              className={cn("flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm", i === active ? "bg-emerald-50 text-emerald-900" : "text-slate-700")}
            >
              <MapPin size={16} className="shrink-0 text-slate-400" aria-hidden />
              <span className="font-medium">{c.name}</span>
              <span className="truncate text-xs text-slate-500">{c.province}</span>
              {c.isRemote && <span className="ml-auto shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Remote area</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
