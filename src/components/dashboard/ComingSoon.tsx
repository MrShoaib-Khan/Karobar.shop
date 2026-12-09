import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";

/** Placeholder for dashboard sections that later phases build. */
export default function ComingSoon({
  title,
  description,
  icon,
  what,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  /** One short sentence on what this page will do. */
  what: ReactNode;
}) {
  return (
    <>
      <PageHeader title={title} description={description} actions={<Badge tone="violet">Coming soon</Badge>} />
      <Card>
        <EmptyState icon={icon} title="We're building this page" description={what} />
      </Card>
    </>
  );
}
