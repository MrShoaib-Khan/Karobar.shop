import { Baby, CakeSlice, Footprints, Gem, Headphones, HeartPulse, Lamp, Shirt, Sparkles, Store, type LucideIcon } from "lucide-react";

import { BUSINESS_CATEGORIES, BUSINESS_CATEGORY_LABELS, type BusinessCategory } from "@/constants/users";
import { cn } from "@/lib/cn";

const ICONS: Record<BusinessCategory, LucideIcon> = {
  clothing: Shirt,
  shoes: Footprints,
  beauty: Sparkles,
  jewellery: Gem,
  home_decor: Lamp,
  electronics_accessories: Headphones,
  food_bakery: CakeSlice,
  kids_toys: Baby,
  health: HeartPulse,
  other: Store,
};

export const CATEGORY_OPTIONS = BUSINESS_CATEGORIES.map((value) => ({ value, label: BUSINESS_CATEGORY_LABELS[value], icon: ICONS[value] }));

/** Big tappable category tiles (radio group). */
export function CategoryPicker({ value, onChange, error }: { value: string; onChange: (value: BusinessCategory) => void; error?: string }) {
  return (
    <fieldset>
      <legend className="mb-1.5 block text-sm font-semibold text-slate-800">
        What do you sell?<span className="ml-0.5 text-red-500" aria-hidden>*</span>
      </legend>
      <div role="radiogroup" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {CATEGORY_OPTIONS.map(({ value: v, label, icon: Icon }) => {
          const selected = v === value;
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(v)}
              className={cn(
                "flex min-h-12 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition",
                selected ? "border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/20" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
              )}
            >
              <Icon size={18} className={selected ? "shrink-0 text-emerald-600" : "shrink-0 text-slate-400"} aria-hidden />
              <span className="min-w-0 leading-tight">{label}</span>
            </button>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Major Pakistani cities, offered as suggestions (any city can be typed). */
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
  "Gujranwala",
  "Sialkot",
  "Sargodha",
  "Bahawalpur",
  "Sukkur",
  "Abbottabad",
  "Mardan",
  "Gujrat",
  "Sahiwal",
  "Okara",
  "Rahim Yar Khan",
  "Sheikhupura",
  "Jhelum",
  "Larkana",
  "Mirpur",
  "Muzaffarabad",
  "Gilgit",
];

export function CityOptions({ id }: { id: string }) {
  return (
    <datalist id={id}>
      {PK_CITIES.map((c) => (
        <option key={c} value={c} />
      ))}
    </datalist>
  );
}
