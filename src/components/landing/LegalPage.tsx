import { FileWarning } from "lucide-react";
import type { ReactNode } from "react";

import Footer from "./Footer";
import Navbar from "./Navbar";

export interface LegalSection {
  id: string;
  title: string;
  body: ReactNode;
}

/** Plain-language legal page: title, draft notice, contents list and numbered sections. */
export function LegalPage({ title, intro, updated, sections }: { title: string; intro: ReactNode; updated: string; sections: LegalSection[] }) {
  return (
    <>
      <Navbar />
      <main id="main" className="flex-1 bg-white">
        <div className="border-b border-slate-100 bg-gradient-to-b from-emerald-50 to-white">
          <div className="mx-auto max-w-3xl px-4 pb-8 pt-10 sm:px-6 sm:pt-14">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-600">Legal</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">{title}</h1>
            <p className="mt-2 text-sm text-slate-500">Last updated {updated}</p>
            <div role="note" className="mt-5 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <FileWarning size={18} className="mt-0.5 shrink-0" aria-hidden />
              <p>
                <b>Draft — review with a lawyer before launch.</b> This is a plain-language draft written for our beta. It will be checked by a lawyer before Karobar.shop opens to everyone.
              </p>
            </div>
            <div className="mt-5 text-[15px] leading-relaxed text-slate-700">{intro}</div>
          </div>
        </div>

        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <nav aria-label="On this page" className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
            <p className="text-sm font-bold text-slate-900">On this page</p>
            <ol className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {sections.map((s, i) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="inline-flex min-h-9 items-center text-emerald-700 hover:text-emerald-900 hover:underline">
                    {i + 1}. {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="mt-10 space-y-10">
            {sections.map((s, i) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`} className="scroll-mt-20">
                <h2 id={`${s.id}-title`} className="text-xl font-extrabold tracking-tight text-slate-950">
                  {i + 1}. {s.title}
                </h2>
                <div className="legal-body mt-3 space-y-3 text-[15px] leading-relaxed text-slate-700 [&_a]:font-semibold [&_a]:text-emerald-700 [&_a:hover]:underline [&_b]:text-slate-900 [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
                  {s.body}
                </div>
              </section>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
