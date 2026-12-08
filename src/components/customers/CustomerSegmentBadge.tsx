
import type { CustomerSegment } from "@/types/customer";
import { Crown, Star, UserPlus, AlertCircle } from "lucide-react";

const config = {
  VIP: {
    style: "bg-amber-50 text-amber-700",
    icon: Crown,
  },
  Regular: {
    style: "bg-indigo-50 text-indigo-700",
    icon: Star,
  },
  New: {
    style: "bg-blue-50 text-blue-700",
    icon: UserPlus,
  },
  "At Risk": {
    style: "bg-red-50 text-red-700",
    icon: AlertCircle,
  },
};

export default function CustomerSegmentBadge({
  segment,
}: {
  segment: CustomerSegment;
}) {
  const { style, icon: Icon } = config[segment];

  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${style}`}>
      <Icon size={13} />
      {segment}
    </span>
  );
}
