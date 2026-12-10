import { cn } from "@/lib/cn";

export function SectionHeading({ eyebrow, title, text, className, dark = false }: { eyebrow: string; title: string; text?: string; className?: string; dark?: boolean }) {
  return (
    <div className={cn("mx-auto max-w-2xl text-center", className)}>
      <p className={cn("text-xs font-bold uppercase tracking-[0.14em]", dark ? "text-emerald-300" : "text-emerald-600")}>{eyebrow}</p>
      <h2 className={cn("mt-2 text-[1.75rem] font-extrabold leading-tight tracking-tight sm:text-4xl", dark ? "text-white" : "text-slate-950")}>{title}</h2>
      {text && <p className={cn("mt-3 text-base leading-relaxed", dark ? "text-emerald-100/80" : "text-slate-600")}>{text}</p>}
    </div>
  );
}
