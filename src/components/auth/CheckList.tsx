
import { Check } from "lucide-react";

interface CheckListProps {
  items: string[];
}

export default function CheckList({ items }: CheckListProps) {
  return (
    <ul className="mt-6 space-y-3">
      {items.map((item) => (
        <li
          key={item}
          className="flex items-center gap-3 text-sm font-medium text-slate-900"
        >
          <span className="flex h-[21px] w-[21px] shrink-0 items-center justify-center rounded-full bg-green-600 text-white">
            <Check size={14} strokeWidth={3} />
          </span>
          {item}
        </li>
      ))}
    </ul>
  );
}
