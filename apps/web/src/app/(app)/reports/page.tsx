"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { DailySalesChart } from "@/components/reports/daily-sales-chart";
import { Button } from "@/components/ui/button";
import { ListCard } from "@/components/ui/data-table";
import { DATE_PRESETS, DateRangeFilter, rangeDays, rangeLabel, type DateRange } from "@/components/ui/date-range";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton, SkeletonCard, SkeletonRegion, SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { apiClient, ApiError } from "@/lib/api-client";
import { saveBlob } from "@/lib/download";
import { formatCurrency, formatPercent } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { addMoney, decimal, roundRupiah, subtractMoney } from "@/lib/money";
import { formatQuantity } from "@/lib/stock";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { DailySalesRow, PaymentMethodRow, ProfitLossSummary, TopItemRow } from "@/lib/types";

const PRESETS = [
  DATE_PRESETS.today,
  DATE_PRESETS.yesterday,
  DATE_PRESETS.week,
  DATE_PRESETS.month,
  DATE_PRESETS.thisMonth,
  DATE_PRESETS.lastMonth,
];

interface Report {
  range: DateRange;
  profitLoss: ProfitLossSummary;
  daily: DailySalesRow[];
  topItems: TopItemRow[];
  methods: PaymentMethodRow[];
}

/** Bagian terhadap keseluruhan dalam persen (1 desimal), 0 bila pembaginya ≤ 0. */
function share(part: number | string, whole: number | string): number {
  const total = decimal(whole);
  return total.greaterThan(0) ? decimal(part).dividedBy(total).times(100).toDecimalPlaces(1).toNumber() : 0;
}

export default function ReportsPage() {
  const ready = useManagementGuard();
  const outlet = useActiveOutlet();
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
    const qs = `outlet_id=${outlet.id}&from=${range.from}&to=${range.to}`;
    try {
      const [profitLoss, daily, topItems, methods] = await Promise.all([
        apiClient.get<ProfitLossSummary>(`/reports/profit-loss?${qs}`),
        apiClient.get<DailySalesRow[]>(`/reports/daily-sales?${qs}`),
        apiClient.get<TopItemRow[]>(`/reports/top-items?${qs}&limit=10`),
        apiClient.get<PaymentMethodRow[]>(`/reports/payment-methods?${qs}`),
      ]);
      if (request !== latest.current) return;
      setReport({ range, profitLoss, daily, topItems, methods });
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

  async function handleExportCsv() {
    if (!outlet) return;
    setExporting(true);
    try {
      const blob = await apiClient.download(
        `/reports/daily-sales/export?outlet_id=${outlet.id}&from=${range.from}&to=${range.to}`,
      );
      saveBlob(blob, `laporan-penjualan-${range.from}_${range.to}.csv`);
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
          <Button variant="outline" disabled={!outlet || exporting} onClick={() => void handleExportCsv()}>
            <Download className="h-4 w-4" />
            {exporting ? "Mengekspor..." : "Ekspor CSV"}
          </Button>
        }
      />

      <DateRangeFilter idPrefix="report" value={range} onChange={setRange} presets={PRESETS} />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRegion label="Memuat laporan" className="flex flex-col gap-6">
          <SkeletonStatCards count={4} className="lg:grid-cols-4" />
          <div className="grid gap-4 xl:grid-cols-3">
            <Skeleton className="h-80 rounded-2xl xl:col-span-2" />
            <SkeletonCard rows={6} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <SkeletonCard rows={5} />
            <SkeletonCard rows={3} />
          </div>
        </SkeletonRegion>
      ) : (
        report && <ReportBody report={report} />
      )}
    </Page>
  );
}

function ReportBody({ report }: { report: Report }) {
  const { profitLoss: pl, daily, topItems, methods, range } = report;
  // Pendapatan = penjualan tanpa pajak (pajak hanya titipan); HPP = selisihnya
  // dengan laba kotor — angka yang sama dengan perhitungan server.
  const revenue = subtractMoney(pl.gross_sales, pl.total_taxes);
  const cost = subtractMoney(revenue, pl.gross_profit);
  const net = Number(pl.net_profit);
  const paymentTotal = addMoney(...methods.map((m) => m.total_amount ?? 0));
  const topRevenue = topItems[0]?.total_revenue ?? 0;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Total penjualan"
          value={formatCurrency(pl.gross_sales)}
          hint={
            Number(pl.total_discounts) > 0
              ? `Sudah dipotong diskon ${formatCurrency(pl.total_discounts)}`
              : "Termasuk pajak, setelah refund"
          }
        />
        <StatCard
          label="Transaksi"
          value={pl.transaction_count.toLocaleString("id-ID")}
          hint={
            pl.transaction_count > 0
              ? `Rata-rata ${formatCurrency(roundRupiah(decimal(pl.gross_sales).dividedBy(pl.transaction_count)))}`
              : "Belum ada transaksi"
          }
        />
        <StatCard
          label="Laba kotor"
          value={formatCurrency(pl.gross_profit)}
          hint={revenue > 0 ? `Margin ${formatPercent(share(pl.gross_profit, revenue))}` : "Penjualan dikurangi pajak & HPP"}
        />
        <StatCard
          label="Laba bersih"
          value={formatCurrency(pl.net_profit)}
          hint={`Setelah pengeluaran ${formatCurrency(pl.total_expenses)}`}
          accent={net > 0 ? "positive" : net < 0 ? "negative" : undefined}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {rangeDays(range) > 1 && (
          <Panel title="Tren penjualan" className="xl:col-span-2">
            <DailySalesChart rows={daily} range={range} />
          </Panel>
        )}
        <Panel title="Laba rugi" className={rangeDays(range) > 1 ? undefined : "xl:col-span-3"}>
          <dl className="flex max-w-xl flex-col text-sm">
            <Line label="Total penjualan" value={pl.gross_sales} />
            <Line label="Pajak (bukan pendapatan)" value={pl.total_taxes} minus />
            <Line label="Harga pokok (HPP)" value={cost} minus />
            <Line label="Laba kotor" value={pl.gross_profit} total />
            <Line label="Pengeluaran" value={pl.total_expenses} minus />
            <Line label="Laba bersih" value={pl.net_profit} total tone={net < 0 ? "negative" : undefined} />
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            HPP diambil dari harga modal tiap produk saat terjual. Produk tanpa HPP membuat laba terlihat lebih besar.
          </p>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Produk terlaris" hint="10 teratas menurut omzet">
          {topItems.length === 0 ? (
            <Empty />
          ) : (
            <ol className="flex flex-col gap-3">
              {topItems.map((item, i) => (
                <ShareRow
                  key={item.item_id ?? item.item_name}
                  rank={i + 1}
                  label={item.item_name}
                  detail={`${formatQuantity(item.total_qty ?? 0)} terjual`}
                  value={formatCurrency(item.total_revenue ?? 0)}
                  percent={share(item.total_revenue ?? 0, topRevenue)}
                />
              ))}
            </ol>
          )}
        </Panel>
        <Panel title="Metode pembayaran" hint="Bagian dari seluruh uang masuk">
          {methods.length === 0 ? (
            <Empty />
          ) : (
            <ul className="flex flex-col gap-3">
              {methods.map((m) => {
                const percent = share(m.total_amount ?? 0, paymentTotal);
                return (
                  <ShareRow
                    key={m.channel_name}
                    label={m.channel_name}
                    detail={`${m.transaction_count} pembayaran · ${formatPercent(percent)}`}
                    value={formatCurrency(m.total_amount ?? 0)}
                    percent={percent}
                  />
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      {daily.length > 0 && <DailyTable rows={daily} />}
    </>
  );
}

function Panel({
  title,
  hint,
  className,
  children,
}: {
  title: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("rounded-2xl border border-border bg-card p-4 sm:p-5", className)}>
      <header className="mb-4">
        <h2 className="text-base font-semibold">{title}</h2>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </header>
      {children}
    </section>
  );
}

const Empty = () => <p className="text-sm text-muted-foreground">Belum ada penjualan pada rentang ini.</p>;

function Line({
  label,
  value,
  minus = false,
  total = false,
  tone,
}: {
  label: string;
  value: number | string;
  minus?: boolean;
  total?: boolean;
  tone?: "negative";
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 py-2",
        total ? "border-t border-border font-semibold" : "text-muted-foreground",
      )}
    >
      <dt>{label}</dt>
      <dd className={cn("tabular-nums", !total && "text-foreground", tone === "negative" && "text-destructive")}>
        {minus && Number(value) > 0 ? "− " : ""}
        {formatCurrency(value)}
      </dd>
    </div>
  );
}

function ShareRow({
  rank,
  label,
  detail,
  value,
  percent,
}: {
  rank?: number;
  label: string;
  detail: string;
  value: string;
  percent: number;
}) {
  return (
    <li className="flex items-start gap-3">
      {rank !== undefined && (
        <span aria-hidden className="w-5 shrink-0 pt-0.5 text-right text-xs tabular-nums text-muted-foreground">
          {rank}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="truncate font-medium">{label}</span>
          <span className="shrink-0 font-semibold tabular-nums">{value}</span>
        </div>
        <div aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, percent)}%` }} />
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
      </div>
    </li>
  );
}

function DailyTable({ rows }: { rows: DailySalesRow[] }) {
  const sum = (key: "gross_sales" | "total_discounts" | "total_taxes" | "gross_profit") =>
    formatCurrency(addMoney(...rows.map((r) => r[key])));
  const count = rows.reduce((total, r) => total + r.transaction_count, 0);
  const numeric = "px-4 py-2.5 text-right tabular-nums";
  return (
    <ListCard label="Rincian penjualan harian">
      <h2 className="border-b border-border px-4 py-3 text-base font-semibold">Rincian per hari</h2>
      <div className="overflow-x-auto rounded-b-2xl">
        <table className="w-full min-w-[42rem] text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30 text-xs text-muted-foreground">
              <th scope="col" className="px-4 py-2.5 text-left font-medium">
                Tanggal
              </th>
              {["Transaksi", "Penjualan", "Diskon", "Pajak", "Laba kotor"].map((h) => (
                <th key={h} scope="col" className="px-4 py-2.5 text-right font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...rows].reverse().map((row) => (
              <tr key={row.sales_date} className="border-b border-border last:border-0 hover:bg-muted/40">
                <td className="px-4 py-2.5">
                  {new Date(`${row.sales_date.slice(0, 10)}T00:00:00`).toLocaleDateString("id-ID", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                  })}
                </td>
                <td className={numeric}>{row.transaction_count}</td>
                <td className={cn(numeric, "font-medium")}>{formatCurrency(row.gross_sales)}</td>
                <td className={cn(numeric, "text-muted-foreground")}>{formatCurrency(row.total_discounts)}</td>
                <td className={cn(numeric, "text-muted-foreground")}>{formatCurrency(row.total_taxes)}</td>
                <td className={numeric}>{formatCurrency(row.gross_profit)}</td>
              </tr>
            ))}
          </tbody>
          {rows.length > 1 && (
            <tfoot>
              <tr className="border-t border-border bg-muted/30 font-semibold">
                <th scope="row" className="px-4 py-2.5 text-left">
                  Total
                </th>
                <td className={numeric}>{count}</td>
                <td className={numeric}>{sum("gross_sales")}</td>
                <td className={numeric}>{sum("total_discounts")}</td>
                <td className={numeric}>{sum("total_taxes")}</td>
                <td className={numeric}>{sum("gross_profit")}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </ListCard>
  );
}
