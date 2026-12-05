import { DailySalesChart } from "@/components/reports/daily-sales-chart";
import {
  Panel,
  PanelButton,
  PaymentMethodList,
  ProfitSummaryList,
  TopItemsList,
} from "@/components/reports/report-panels";
import { rangeDays, rangeLabel } from "@/components/ui/date-range";
import { StatCard } from "@/components/ui/stat-card";
import { DeltaBadge } from "@/components/reports/delta-badge";
import { formatCurrency, formatPercent } from "@/lib/format";
import { todayIso } from "@/lib/dates";
import { decimal, roundRupiah } from "@/lib/money";
import { compare, profitParts, share } from "@/lib/reports";
import type { Report, ReportTab } from "@/components/reports/types";

export function OverviewTab({ report, onOpenTab }: { report: Report; onOpenTab: (tab: ReportTab) => void }) {
  const { profitLoss: pl, previous, daily, topItems, methods, range } = report;
  const { revenue } = profitParts(pl);
  const net = Number(pl.net_profit);
  // Periode sebelumnya yang benar-benar kosong tidak dibandingkan: "naik dari nol" menyesatkan.
  const before =
    previous && (previous.profitLoss.transaction_count > 0 || Number(previous.profitLoss.total_expenses) > 0)
      ? previous.profitLoss
      : null;

  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Total penjualan"
            value={formatCurrency(pl.gross_sales)}
            badge={before && <DeltaBadge delta={compare(pl.gross_sales, before.gross_sales)} />}
            hint={
              Number(pl.total_discounts) > 0
                ? `Sudah dipotong diskon ${formatCurrency(pl.total_discounts)}`
                : "Termasuk pajak, setelah refund"
            }
          />
          <StatCard
            label="Transaksi"
            value={pl.transaction_count.toLocaleString("id-ID")}
            badge={
              before && <DeltaBadge delta={compare(pl.transaction_count, before.transaction_count, { money: false })} />
            }
            hint={
              pl.transaction_count > 0
                ? `Rata-rata ${formatCurrency(roundRupiah(decimal(pl.gross_sales).dividedBy(pl.transaction_count)))}`
                : "Belum ada transaksi"
            }
          />
          <StatCard
            label="Laba kotor"
            value={formatCurrency(pl.gross_profit)}
            badge={before && <DeltaBadge delta={compare(pl.gross_profit, before.gross_profit)} />}
            hint={
              revenue > 0
                ? `Margin ${formatPercent(share(pl.gross_profit, revenue))}`
                : "Penjualan dikurangi pajak & HPP"
            }
          />
          <StatCard
            label="Laba bersih"
            value={formatCurrency(pl.net_profit)}
            badge={before && <DeltaBadge delta={compare(pl.net_profit, before.net_profit)} />}
            hint={`Setelah pengeluaran ${formatCurrency(pl.total_expenses)}`}
            accent={net > 0 ? "positive" : net < 0 ? "negative" : undefined}
          />
        </div>
        {previous && (
          <p className="text-xs text-muted-foreground">
            {before
              ? `Panah membandingkan dengan ${rangeLabel(previous.range)}${
                  range.to === todayIso() ? " · hari ini masih berjalan" : ""
                }.`
              : `Belum ada data pada ${rangeLabel(previous.range)} untuk dibandingkan.`}
          </p>
        )}
      </div>

      {rangeDays(range) > 1 && (
        <Panel
          title="Tren penjualan"
          action={<PanelButton onClick={() => onOpenTab("penjualan")}>Rincian harian</PanelButton>}
        >
          <DailySalesChart rows={daily} range={range} />
        </Panel>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Panel
          title="Laba rugi"
          className="md:col-span-2 xl:col-span-1"
          action={<PanelButton onClick={() => onOpenTab("laba-rugi")}>Rincian</PanelButton>}
        >
          <ProfitSummaryList profitLoss={pl} />
        </Panel>
        <Panel
          title="Produk terlaris"
          hint="5 teratas menurut omzet"
          action={topItems.length > 0 && <PanelButton onClick={() => onOpenTab("produk")}>Lihat semua</PanelButton>}
        >
          <TopItemsList items={topItems.slice(0, 5)} />
        </Panel>
        <Panel title="Metode pembayaran" hint="Cara pelanggan membayar">
          <PaymentMethodList methods={methods} />
        </Panel>
      </div>
    </>
  );
}
