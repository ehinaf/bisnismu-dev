import { DeltaBadge } from "@/components/reports/delta-badge";
import {
  Empty,
  Panel,
  PanelLink,
  profitLines,
  ShareRow,
  signedAmount,
  type ProfitLine,
} from "@/components/reports/report-panels";
import type { Report } from "@/components/reports/types";
import { rangeLabel } from "@/components/ui/date-range";
import { formatCurrency, formatPercent } from "@/lib/format";
import { compare, share } from "@/lib/reports";
import { cn } from "@/lib/utils";

export function ProfitTab({ report }: { report: Report }) {
  const { profitLoss: pl, previous, range } = report;
  const lines = profitLines(pl, previous?.profitLoss);
  const expenses = pl.expenses_by_category;
  const delta = (line: ProfitLine) =>
    line.previous !== undefined && (
      <DeltaBadge delta={compare(line.value, line.previous, { higherIsBetter: line.higherIsBetter })} />
    );

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-5">
      <Panel title="Laba rugi" hint={rangeLabel(range)} className="xl:col-span-3">
        <table className="w-full text-sm">
          <thead className={cn(!previous && "sr-only")}>
            <tr className="text-xs text-muted-foreground">
              <th scope="col" className="pb-2 text-left font-medium">
                <span className="sr-only">Keterangan</span>
              </th>
              <th scope="col" className="pb-2 text-right font-medium">
                Periode ini
              </th>
              {previous && (
                <>
                  <th scope="col" className="hidden pb-2 pl-4 text-right font-medium sm:table-cell">
                    {rangeLabel(previous.range)}
                  </th>
                  <th scope="col" className="hidden pb-2 pl-4 text-right font-medium sm:table-cell">
                    Perubahan
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.label} className={cn(line.total && "border-t border-border font-semibold")}>
                <th
                  scope="row"
                  className={cn(
                    "py-2.5 pr-3 text-left",
                    line.total ? "font-semibold" : "font-normal text-muted-foreground",
                  )}
                >
                  {line.label}
                </th>
                <td
                  className={cn(
                    "whitespace-nowrap py-2.5 text-right tabular-nums",
                    Number(line.value) < 0 && "text-destructive",
                  )}
                >
                  {signedAmount(line.value, line.minus)}
                  {/* Di ponsel perubahan menumpang di bawah angka supaya tabel muat. */}
                  {delta(line) && <span className="block sm:hidden">{delta(line)}</span>}
                </td>
                {previous && line.previous !== undefined && (
                  <>
                    <td className="hidden whitespace-nowrap py-2.5 pl-4 text-right font-normal tabular-nums text-muted-foreground sm:table-cell">
                      {signedAmount(line.previous, line.minus)}
                    </td>
                    <td className="hidden whitespace-nowrap py-2.5 pl-4 text-right sm:table-cell">{delta(line)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
          {Number(pl.total_discounts) > 0 &&
            `Total penjualan sudah dipotong diskon ${formatCurrency(pl.total_discounts)}. `}
          HPP diambil dari harga modal tiap produk saat terjual; produk tanpa HPP membuat laba terlihat lebih besar.
        </p>
      </Panel>

      <Panel
        title="Pengeluaran per kategori"
        hint={expenses.length > 0 ? `Total ${formatCurrency(pl.total_expenses)}` : undefined}
        className="xl:col-span-2"
        action={<PanelLink href="/expenses">Kelola</PanelLink>}
      >
        {expenses.length === 0 ? (
          <Empty>Belum ada pengeluaran pada rentang ini.</Empty>
        ) : (
          <ul className="flex flex-col gap-3">
            {expenses.map((category) => {
              const percent = share(category.total_amount, pl.total_expenses);
              return (
                <ShareRow
                  key={category.category_id ?? "none"}
                  label={category.category_name}
                  detail={`${formatPercent(percent)} dari pengeluaran`}
                  value={formatCurrency(category.total_amount)}
                  percent={percent}
                />
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
