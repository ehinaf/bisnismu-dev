import { DailySalesChart } from "@/components/reports/daily-sales-chart";
import { DailyTable } from "@/components/reports/daily-table";
import { Empty, Panel, PaymentMethodList } from "@/components/reports/report-panels";
import type { Report } from "@/components/reports/types";
import { rangeDays } from "@/components/ui/date-range";
import { cn } from "@/lib/utils";

export function SalesTab({ report }: { report: Report }) {
  const { daily, methods, range } = report;
  const trend = rangeDays(range) > 1;
  return (
    <>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {trend && (
          <Panel title="Tren penjualan" className="xl:col-span-2">
            <DailySalesChart rows={daily} range={range} />
          </Panel>
        )}
        <Panel title="Metode pembayaran" hint="Cara pelanggan membayar" className={cn(!trend && "xl:col-span-3")}>
          <div className={cn(!trend && "max-w-xl")}>
            <PaymentMethodList methods={methods} />
          </div>
        </Panel>
      </div>
      {daily.length > 0 ? (
        <DailyTable rows={daily} />
      ) : (
        <Panel title="Rincian per hari">
          <Empty />
        </Panel>
      )}
    </>
  );
}
