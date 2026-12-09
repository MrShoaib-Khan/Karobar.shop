import { Badge, type BadgeTone } from "@/components/ui";
import { CUSTOMER_SEGMENT_LABELS, type CustomerSegment } from "@/types/customer";

const TONES: Record<CustomerSegment, BadgeTone> = { vip: "violet", regular: "blue", new: "green", at_risk: "amber" };

export const SEGMENT_HINTS: Record<CustomerSegment, string> = {
  vip: "5+ orders or Rs 50,000+ spent",
  regular: "Ordered more than once",
  new: "First order (or none yet)",
  at_risk: "No order in 60 days",
};

export default function SegmentBadge({ segment, className }: { segment: CustomerSegment; className?: string }) {
  return (
    <Badge tone={TONES[segment]} className={className}>
      {CUSTOMER_SEGMENT_LABELS[segment]}
    </Badge>
  );
}
