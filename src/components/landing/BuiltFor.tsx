import { Cake, Footprints, Gem, Home, Palette, Shirt, Smartphone, ToyBrick, type LucideIcon } from "lucide-react";

const KINDS: { icon: LucideIcon; label: string }[] = [
  { icon: Shirt, label: "Clothing & lawn" },
  { icon: Footprints, label: "Shoes" },
  { icon: Palette, label: "Beauty" },
  { icon: Gem, label: "Jewellery" },
  { icon: Home, label: "Home decor" },
  { icon: Cake, label: "Food & bakery" },
  { icon: ToyBrick, label: "Kids & toys" },
  { icon: Smartphone, label: "Accessories" },
];

/** Who it is for — instead of made-up logos and numbers. */
export default function BuiltFor() {
  return (
    <section aria-labelledby="built-for" className="border-y border-slate-100 bg-slate-50/70 py-8">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <p id="built-for" className="text-center text-sm font-semibold text-slate-600">
          Built for Instagram boutiques, WhatsApp sellers and small shops across Pakistan
        </p>
        <ul className="mt-4 flex flex-wrap justify-center gap-2">
          {KINDS.map(({ icon: Icon, label }) => (
            <li key={label} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700">
              <Icon size={15} className="text-emerald-600" aria-hidden /> {label}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
