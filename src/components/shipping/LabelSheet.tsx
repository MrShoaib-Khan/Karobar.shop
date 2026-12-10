import { notFound, redirect } from "next/navigation";

import { isHttpError } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getLabelData, type LabelDTO } from "@/services/shipping";

import { Label } from "./Label";
import { PrintToolbar } from "./PrintToolbar";

const PRINT_CSS = {
  a6: "@page { size: 105mm 148mm; margin: 0 } .sheet { width: 105mm; height: 148mm; } @media screen and (max-width: 440px) { .sheet { zoom: 0.85; } }",
  a4: "@page { size: A4; margin: 0 } .sheet { width: 210mm; height: 297mm; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 0; } @media screen and (max-width: 840px) { .sheet { zoom: 0.44; } }",
};

/**
 * Printable labels for the signed-in seller's shipments. Not signed in → login; another seller's
 * (or unknown) shipment → 404.
 */
export async function LabelSheet({ ids, size, path }: { ids: string[]; size: "a6" | "a4"; path: string }) {
  let sellerId;
  try {
    ({ sellerId } = await requireSeller());
  } catch (error) {
    if (isHttpError(error) && error.status === 401) redirect(`/auth/login?next=${encodeURIComponent(path)}`);
    notFound();
  }

  const labels: LabelDTO[] = [];
  for (const id of ids.slice(0, 100)) {
    try {
      labels.push(await getLabelData(sellerId, id));
    } catch (error) {
      if (isHttpError(error) && error.status === 404) notFound();
      throw error;
    }
  }
  if (!labels.length) notFound();

  const pages = size === "a4" ? Array.from({ length: Math.ceil(labels.length / 4) }, (_, i) => labels.slice(i * 4, i * 4 + 4)) : labels.map((l) => [l]);
  const join = (s: string) => `${path.split("?")[0]}?${new URLSearchParams({ ...(path.includes("ids=") ? { ids: ids.join(",") } : {}), size: s })}`;

  return (
    <div className="min-h-dvh bg-slate-100 print:bg-white">
      <style>{`${PRINT_CSS[size]} @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .sheet { box-shadow: none !important; margin: 0 !important; break-after: page; } } .label { box-sizing: border-box; }`}</style>
      <PrintToolbar count={labels.length} size={size} hrefFor={{ a6: join("a6"), a4: join("a4") }} />
      <div className="flex flex-col items-center gap-6 py-6 print:block print:p-0">
        {pages.map((page, i) => (
          <div key={i} className={`sheet overflow-hidden bg-white shadow-card ${size === "a4" ? "p-[5mm]" : ""}`}>
            {page.map((l) => (
              <Label key={l.shipment.id} data={l} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
