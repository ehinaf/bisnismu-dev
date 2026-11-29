"use client";

import { useState } from "react";
import { OpnamesPanel } from "@/components/stock-ops/opnames-panel";
import { OutletPricesPanel } from "@/components/stock-ops/outlet-prices-panel";
import { TransfersPanel } from "@/components/stock-ops/transfers-panel";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { useActiveOutlet } from "@/lib/stores/outlet-store";

const TABS = [
  { value: "transfers", label: "Transfer Stok" },
  { value: "opnames", label: "Stock Opname" },
  { value: "prices", label: "Harga per Outlet" },
];

export default function StockTransfersPage() {
  const ready = useManagementGuard();
  const outlet = useActiveOutlet();
  const [tab, setTab] = useState("transfers");

  if (!ready) return null;

  return (
    <Page width="full">
      <PageHeader
        title="Transfer & Opname"
        description={`${outlet ? `${outlet.name} — ` : ""}stok antar outlet, hitung fisik, dan harga per cabang`}
        backHref="/stock"
        backLabel="Stok"
      />
      <Tabs items={TABS} value={tab} onChange={setTab} />
      {tab === "transfers" ? <TransfersPanel /> : tab === "opnames" ? <OpnamesPanel /> : <OutletPricesPanel />}
    </Page>
  );
}
