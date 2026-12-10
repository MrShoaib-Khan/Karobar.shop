import { Building2, Smartphone } from "lucide-react";

import type { PaymentInstructions } from "@/services/billing/payment-info";

/** Bank / JazzCash / EasyPaisa details for paying Karobar. */
export function HowToPay({ info, reference, adminHint }: { info: PaymentInstructions; reference?: string; adminHint?: boolean }) {
  if (!info.configured) {
    return adminHint ? (
      <p className="text-sm text-slate-500">
        Add your account details with the <code className="rounded bg-slate-100 px-1 text-xs">BILLING_*</code> settings (bank, JazzCash, EasyPaisa) so sellers see how to pay you.
      </p>
    ) : (
      <p className="text-sm text-slate-600">Our team will share payment details with you on WhatsApp.</p>
    );
  }
  return (
    <div className="space-y-2.5 text-sm">
      {info.bank && (
        <div className="flex gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
          <Building2 size={18} className="mt-0.5 shrink-0 text-slate-500" aria-hidden />
          <div className="min-w-0">
            <p className="font-semibold text-slate-900">{info.bank.bankName}</p>
            <p className="text-slate-600">{info.bank.accountTitle}</p>
            <p className="break-all font-mono text-[13px] text-slate-800">{info.bank.accountNumber}</p>
          </div>
        </div>
      )}
      {(info.jazzcash || info.easypaisa) && (
        <div className="flex gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
          <Smartphone size={18} className="mt-0.5 shrink-0 text-slate-500" aria-hidden />
          <div>
            {info.jazzcash && (
              <p>
                <span className="text-slate-500">JazzCash</span> <span className="font-mono font-semibold text-slate-900">{info.jazzcash}</span>
              </p>
            )}
            {info.easypaisa && (
              <p>
                <span className="text-slate-500">EasyPaisa</span> <span className="font-mono font-semibold text-slate-900">{info.easypaisa}</span>
              </p>
            )}
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500">
        {reference ? <>Reference: <strong className="text-slate-700">{reference}</strong>. </> : null}
        {info.note}
      </p>
    </div>
  );
}
