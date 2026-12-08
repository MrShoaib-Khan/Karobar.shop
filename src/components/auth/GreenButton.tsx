
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";

export default function GreenButton({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <button
      type="submit"
      className="flex h-[45px] cursor-pointer w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-green-500 to-green-700 text-sm font-bold text-white shadow-lg transition hover:-translate-y-0.5 hover:brightness-110"
    >
      {children}
      <ArrowRight size={17} />
    </button>
  );
}
