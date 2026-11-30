import { ListCard } from "@/components/ui/data-table";
import { formatCurrency } from "@/lib/format";
import { addMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { DailySalesRow } from "@/lib/types";

const dayLabel = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

type Totals = Omit<DailySalesRow, "sales_date" | "gross_sales" | "total_discounts" | "total_taxes" | "gross_profit"> &
  Record<"gross_sales" | "total_discounts" | "total_taxes" | "gross_profit", number | string>;

// Terbaru dulu. Di ponsel tiap hari jadi satu baris ringkas supaya diskon, pajak,
// dan laba tidak tersembunyi di luar layar.
export function DailyTable({ rows }: { rows: DailySalesRow[] }) {
  const sum = (key: "gross_sales" | "total_discounts" | "total_taxes" | "gross_profit") =>
    addMoney(...rows.map((r) => r[key]));
  const total: Totals = {
    transaction_count: rows.reduce((count, r) => count + r.transaction_count, 0),
    gross_sales: sum("gross_sales"),
    total_discounts: sum("total_discounts"),
    total_taxes: sum("total_taxes"),
    gross_profit: sum("gross_profit"),
  };
  const newestFirst = [...rows].reverse();
  const numeric = "px-4 py-2.5 text-right tabular-nums";

  return (
    <ListCard label="Rincian penjualan harian">
      <h2 className="border-b border-border px-4 py-3 text-base font-semibold">Rincian per hari</h2>

      <div className="hidden overflow-x-auto rounded-b-2xl md:block">
        <table className="w-full text-sm">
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
            {newestFirst.map((row) => (
              <tr key={row.sales_date} className="border-b border-border last:border-0 hover:bg-muted/40">
                <td className="px-4 py-2.5">{dayLabel(row.sales_date)}</td>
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
                <td className={numeric}>{total.transaction_count}</td>
                <td className={numeric}>{formatCurrency(total.gross_sales)}</td>
                <td className={numeric}>{formatCurrency(total.total_discounts)}</td>
                <td className={numeric}>{formatCurrency(total.total_taxes)}</td>
                <td className={numeric}>{formatCurrency(total.gross_profit)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <ul className="divide-y divide-border md:hidden">
        {newestFirst.map((row) => (
          <MobileRow key={row.sales_date} label={dayLabel(row.sales_date)} row={row} />
        ))}
        {rows.length > 1 && <MobileRow label="Total" row={total} className="rounded-b-2xl bg-muted/30 font-semibold" />}
      </ul>
    </ListCard>
  );
}

function MobileRow({ label, row, className }: { label: string; row: Totals; className?: string }) {
  const detail = [
    `${row.transaction_count} transaksi`,
    Number(row.total_discounts) !== 0 && `diskon ${formatCurrency(row.total_discounts)}`,
    Number(row.total_taxes) !== 0 && `pajak ${formatCurrency(row.total_taxes)}`,
  ].filter(Boolean);
  return (
    <li className={cn("flex items-start justify-between gap-3 px-4 py-3 text-sm", className)}>
      <div className="min-w-0">
        <p className="font-medium">{label}</p>
        <p className="mt-0.5 text-xs font-normal text-muted-foreground">{detail.join(" · ")}</p>
      </div>
      <div className="shrink-0 text-right tabular-nums">
        <p className="font-semibold">{formatCurrency(row.gross_sales)}</p>
        <p className="mt-0.5 text-xs font-normal text-muted-foreground">Laba {formatCurrency(row.gross_profit)}</p>
      </div>
    </li>
  );
}
