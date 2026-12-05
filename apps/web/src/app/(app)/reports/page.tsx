"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronDown, Download } from "lucide-react";
import { OverviewTab } from "@/components/reports/overview-tab";
import { PayablesTab } from "@/components/reports/payables-tab";
import { ProductsTab, TOP_ITEMS_LIMIT } from "@/components/reports/products-tab";
import { ProfitTab } from "@/components/reports/profit-tab";
import { SalesTab } from "@/components/reports/sales-tab";
import { REPORT_TABS, type Report, type ReportTab } from "@/components/reports/types";
import { DATE_PRESETS, DateRangeFilter, rangeLabel, type DateRange } from "@/components/ui/date-range";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { RowMenu } from "@/components/ui/row-menu";
import { Skeleton, SkeletonCard, SkeletonRegion, SkeletonStatCards } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";
import { apiClient, ApiError } from "@/lib/api-client";
import { saveBlob } from "@/lib/download";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { previousRange } from "@/lib/reports";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import type { DailySalesRow, PaymentMethodRow, ProfitLossSummary, TopItemRow } from "@/lib/types";

const PRESETS = [
  DATE_PRESETS.today,
  DATE_PRESETS.yesterday,
  DATE_PRESETS.week,
  DATE_PRESETS.month,
  DATE_PRESETS.thisMonth,
  DATE_PRESETS.lastMonth,
];

const EXPORTS = [
  { label: "Penjualan harian (CSV)", path: "/reports/daily-sales/export", filename: "laporan-penjualan" },
  { label: "Pengeluaran (CSV)", path: "/reports/expenses/export", filename: "pengeluaran" },
  { label: "Utang supplier (CSV)", path: "/procurement/payables/export", filename: "utang-supplier" },
];

// useSearchParams butuh batas Suspense saat halaman dirender statis.
export default function ReportsPage() {
  return (
    <Suspense fallback={null}>
      <Reports />
    </Suspense>
  );
}

function Reports() {
  const ready = useManagementGuard();
  const outlet = useActiveOutlet();
  const requested = useSearchParams().get("tab");
  // Tab disimpan di URL supaya muat ulang tetap di tab yang sama.
  const [tab, setTab] = useState<ReportTab>(
    () => REPORT_TABS.find((t) => t.value === requested)?.value ?? "ringkasan",
  );
  const [range, setRange] = useState<DateRange>(() => DATE_PRESETS.today.range());
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  // Respons rentang lama yang datang belakangan tidak boleh menimpa yang baru.
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!outlet) return;
    const request = ++latest.current;
    setLoading(true);
    setError(null);
    const query = ({ from, to }: DateRange) => `outlet_id=${outlet.id}&from=${from}&to=${to}`;
    const qs = query(range);
    const before = previousRange(range);
    try {
      const [profitLoss, previous, daily, topItems, methods] = await Promise.all([
        apiClient.get<ProfitLossSummary>(`/reports/profit-loss?${qs}`),
        apiClient
          .get<ProfitLossSummary>(`/reports/profit-loss?${query(before)}`)
          .then((pl) => ({ range: before, profitLoss: pl }))
          .catch(() => null),
        apiClient.get<DailySalesRow[]>(`/reports/daily-sales?${qs}`),
        apiClient.get<TopItemRow[]>(`/reports/top-items?${qs}&limit=${TOP_ITEMS_LIMIT}`),
        apiClient.get<PaymentMethodRow[]>(`/reports/payment-methods?${qs}`),
      ]);
      if (request !== latest.current) return;
      setReport({ range, profitLoss, previous, daily, topItems, methods });
    } catch (err) {
      if (request !== latest.current) return;
      setReport(null);
      setError(err instanceof ApiError ? err.message : "Gagal memuat laporan.");
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [outlet, range]);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  function openTab(value: string) {
    const next = REPORT_TABS.find((t) => t.value === value)?.value ?? "ringkasan";
    setTab(next);
    window.history.replaceState(null, "", `?tab=${next}`);
  }

  async function handleExport({ path, filename }: (typeof EXPORTS)[number]) {
    if (!outlet) return;
    setExporting(true);
    try {
      const blob = await apiClient.download(
        `${path}?outlet_id=${outlet.id}&from=${range.from}&to=${range.to}`,
      );
      if (blob.size === 0) toast.info("Tidak ada data untuk diekspor pada rentang ini.");
      else saveBlob(blob, `${filename}-${range.from}_${range.to}.csv`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mengekspor CSV.");
    } finally {
      setExporting(false);
    }
  }

  if (!ready) return null;

  return (
    <Page width="full">
      <PageHeader
        title="Laporan"
        description={`${outlet ? `${outlet.name} · ` : ""}${rangeLabel(range)}`}
        action={
          <RowMenu
            label="Ekspor laporan"
            disabled={!outlet || exporting}
            trigger={
              <>
                <Download className="h-4 w-4" />
                {exporting ? "Mengekspor..." : "Ekspor"}
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              </>
            }
            items={EXPORTS.map((e) => ({ label: e.label, onSelect: () => void handleExport(e) }))}
          />
        }
      />

      <DateRangeFilter idPrefix="report" value={range} onChange={setRange} presets={PRESETS} />

      <Tabs items={[...REPORT_TABS]} value={tab} onChange={openTab} />

      {error && tab !== "utang" && <ErrorBanner message={error} onRetry={() => void load()} />}

      {tab === "utang" ? (
        // Utang supplier dimuat sendiri (endpoint pembelian), tidak menunggu laporan penjualan.
        outlet && (
          <div role="tabpanel">
            <PayablesTab outletId={outlet.id} range={range} />
          </div>
        )
      ) : loading ? (
        <SkeletonRegion label="Memuat laporan" className="flex flex-col gap-6">
          {tab === "ringkasan" && <SkeletonStatCards count={4} className="lg:grid-cols-4" />}
          <Skeleton className="h-80 rounded-2xl" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <SkeletonCard rows={5} />
            <SkeletonCard rows={5} />
            <SkeletonCard rows={3} />
          </div>
        </SkeletonRegion>
      ) : (
        report && (
          <div role="tabpanel" className="flex flex-col gap-4">
            {tab === "ringkasan" && <OverviewTab report={report} onOpenTab={openTab} />}
            {tab === "penjualan" && <SalesTab report={report} />}
            {tab === "produk" && <ProductsTab items={report.topItems} />}
            {tab === "laba-rugi" && <ProfitTab report={report} />}
          </div>
        )
      )}
    </Page>
  );
}
