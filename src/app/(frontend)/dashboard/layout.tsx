import { ReactNode } from "react";
import Sidebar from "@/components/dashboard/Sidebar";
import Header from "@/components/dashboard/Header";

export default function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#f1f5fc]">
      <Sidebar />

      <main className="min-h-screen pl-[260px]">
        <div className="mx-auto max-w-[1800px] p-5 lg:p-6">
          <Header />
          {children}
        </div>
      </main>
    </div>
  );
}