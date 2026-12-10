"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { Button, PageHeader, Tabs, type TabItem } from "@/components/ui";

import { useUrlParams } from "../orders/bits";

import CodTab from "./CodTab";
import { useCodCollections, usePayments } from "./hooks";
import LedgerTab from "./LedgerTab";
import OverviewTab from "./OverviewTab";
import ProofsTab from "./ProofsTab";
import RemittanceModal from "./RemittanceModal";
import SettingsTab from "./SettingsTab";

const TABS = ["overview", "proofs", "cod", "ledger", "settings"] as const;
type Tab = (typeof TABS)[number];

export default function PaymentsPage() {
  const { values, set } = useUrlParams(["tab"] as const);
  const tab: Tab = (TABS as readonly string[]).includes(values.tab) ? (values.tab as Tab) : "overview";
  const [recording, setRecording] = useState(false);
  const proofs = usePayments({ status: "submitted", limit: 50 });
  const cod = useCodCollections();

  const items: TabItem<Tab>[] = [
    { value: "overview", label: "Overview" },
    { value: "proofs", label: "Screenshots", count: proofs.data?.counts.submitted || undefined },
    { value: "cod", label: "COD collections", count: cod.data?.totals.overdueParcels || undefined },
    { value: "ledger", label: "Ledger" },
    { value: "settings", label: "Settings" },
  ];

  return (
    <>
      <PageHeader
        title="Payments"
        description="What you've been paid, payment screenshots to check, and COD money still with couriers."
        actions={
          <Button icon={<Plus size={16} aria-hidden />} onClick={() => setRecording(true)}>
            Record courier payment
          </Button>
        }
      />
      <Tabs items={items} value={tab} onChange={(v) => set({ tab: v === "overview" ? "" : v })} bleed={false} className="mb-4" ariaLabel="Payments sections" />
      {tab === "overview" && <OverviewTab />}
      {tab === "proofs" && <ProofsTab />}
      {tab === "cod" && <CodTab onRecord={() => setRecording(true)} />}
      {tab === "ledger" && <LedgerTab />}
      {tab === "settings" && <SettingsTab />}
      {recording && <RemittanceModal parcels={cod.data?.items ?? []} onClose={() => setRecording(false)} />}
    </>
  );
}
