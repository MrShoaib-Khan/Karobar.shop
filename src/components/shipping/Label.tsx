import { courierName } from "@/constants/couriers";
import { PAYMENT_METHOD_LABELS } from "@/constants/payments";
import { displayPhone, formatDate, formatRs } from "@/services/orders/format";

import { Barcode } from "./Barcode";
import { formatKg } from "./format";
import type { LabelDTO } from "./types";

/** One shipping label / AWB (A6, 105 × 148 mm). Pure markup — used by the print pages. */
export function Label({ data }: { data: LabelDTO }) {
  const s = data.shipment;
  const cod = s.codAmount > 0;
  return (
    <article className="label relative flex h-full flex-col overflow-hidden border border-black bg-white p-[4mm] text-[9pt] leading-tight text-black">
      <header className="flex items-start justify-between gap-2 border-b-2 border-black pb-[2mm]">
        <div>
          <p className="text-[15pt] font-black uppercase tracking-tight">{s.courier ? courierName(s.courier) : "Self delivery"}</p>
          <p className="text-[8pt]">
            Booked {formatDate(s.bookedAt)} · {s.destination.city}
          </p>
        </div>
        <div className={`shrink-0 border-2 border-black px-[2mm] py-[1mm] text-right ${cod ? "bg-black text-white" : ""}`}>
          <p className="text-[7pt] font-bold uppercase">{cod ? "Collect cash" : "Prepaid"}</p>
          <p className="text-[13pt] font-black">{cod ? formatRs(s.codAmount) : PAYMENT_METHOD_LABELS[data.paymentMethod]}</p>
        </div>
      </header>

      <div className="py-[2mm] text-center">
        <Barcode value={s.trackingNumber ?? ""} className="mx-auto h-[16mm] w-full" />
        <p className="mt-[1mm] font-mono text-[11pt] font-bold tracking-wider">{s.trackingNumber}</p>
      </div>

      <section className="border-y border-black py-[2mm]">
        <p className="text-[7pt] font-bold uppercase">To</p>
        <p className="text-[12pt] font-black">{s.destination.name}</p>
        <p className="text-[10pt] font-bold">{displayPhone(s.destination.phone)}</p>
        <p className="mt-[0.5mm]">{[s.destination.line1, s.destination.area].filter(Boolean).join(", ")}</p>
        <p className="text-[13pt] font-black uppercase">{s.destination.city}</p>
      </section>

      <section className="py-[2mm]">
        <p className="text-[7pt] font-bold uppercase">From</p>
        <p className="font-bold">{data.seller.businessName}</p>
        <p>
          {data.seller.address}
          {data.seller.city ? `, ${data.seller.city}` : ""}
        </p>
        {data.seller.phone && <p>{displayPhone(data.seller.phone)}</p>}
      </section>

      {s.testMode && <p className="mb-[2mm] mt-auto border-2 border-dashed border-black py-[1mm] text-center text-[8pt] font-black tracking-widest">TEST — NOT A REAL BOOKING</p>}
      <footer className="mt-auto grid grid-cols-4 gap-[1mm] border-t-2 border-black pt-[2mm] text-[8pt]">
        <div>
          <p className="text-[6.5pt] uppercase">Order</p>
          <p className="font-bold">{s.orderNumber}</p>
        </div>
        <div>
          <p className="text-[6.5pt] uppercase">Weight</p>
          <p className="font-bold">{formatKg(s.chargeableWeightGrams)}</p>
        </div>
        <div>
          <p className="text-[6.5pt] uppercase">Pieces</p>
          <p className="font-bold">{s.pieces}</p>
        </div>
        <div>
          <p className="text-[6.5pt] uppercase">Handling</p>
          <p className="font-bold">{s.fragile ? "FRAGILE" : "Normal"}</p>
        </div>
        <p className="col-span-4 mt-[1mm] truncate">Contents: {s.contents || data.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</p>
      </footer>
    </article>
  );
}
