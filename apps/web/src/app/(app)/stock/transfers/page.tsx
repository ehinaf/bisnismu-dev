"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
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

// useSearchParams butuh batas Suspense saat halaman dirender statis.
export default function StockTransfersPage() {
  return (
    <Suspense fallback={null}>
      <StockTransfers />
    </Suspense>
  );
}

function StockTransfers() {
  const ready = useManagementGuard();
  const outlet = useActiveOutlet();
  const requested = useSearchParams().get("tab");
  // ?tab=opnames dipakai tautan "kembali" dari halaman opname.
  const [tab, setTab] = useState(() => (TABS.some((t) => t.value === requested) ? requested! : "transfers"));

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
