import type { Metadata } from "next";
import { Suspense } from "react";

import { LabelSheet } from "@/components/shipping/LabelSheet";

export const metadata: Metadata = { title: "Shipping label — Karobar" };

type Props = { params: Promise<{ shipmentId: string }>; searchParams: Promise<{ size?: string }> };

async function Content({ params, searchParams }: Props) {
  const [{ shipmentId }, { size }] = await Promise.all([params, searchParams]);
  const s = size === "a4" ? "a4" : "a6";
  return <LabelSheet ids={[shipmentId]} size={s} path={`/print/label/${shipmentId}?size=${s}`} />;
}

/** /print/label/:shipmentId?size=a6|a4 — printable label / AWB (owner only). */
export default function Page(props: Props) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">Loading label…</p>}>
      <Content {...props} />
    </Suspense>
  );
}
