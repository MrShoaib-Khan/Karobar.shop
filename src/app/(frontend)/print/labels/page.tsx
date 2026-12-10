import type { Metadata } from "next";
import { Suspense } from "react";

import { LabelSheet } from "@/components/shipping/LabelSheet";

export const metadata: Metadata = { title: "Shipping labels — Karobar" };

type Props = { searchParams: Promise<{ ids?: string; size?: string }> };

async function Content({ searchParams }: Props) {
  const { ids = "", size } = await searchParams;
  const list = ids.split(",").map((s) => s.trim()).filter(Boolean);
  const s = size === "a6" ? "a6" : "a4";
  return <LabelSheet ids={list} size={s} path={`/print/labels?ids=${list.join(",")}&size=${s}`} />;
}

/** /print/labels?ids=a,b,c&size=a4|a6 — several labels at once (owner only). */
export default function Page(props: Props) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">Loading labels…</p>}>
      <Content {...props} />
    </Suspense>
  );
}
