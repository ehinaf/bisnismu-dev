import { useState } from "react";
import { Empty, Panel, quantityWithUnit, ShareBar } from "@/components/reports/report-panels";
import { DataTable } from "@/components/ui/data-table";
import { FilterChips } from "@/components/ui/filter-chips";
import { formatCurrency, formatPercent } from "@/lib/format";
import { decimal, subtractMoney } from "@/lib/money";
import { share } from "@/lib/reports";
import type { TopItemRow } from "@/lib/types";

export const TOP_ITEMS_LIMIT = 100;

type Sort = "revenue" | "qty" | "profit";

const SORTS = [
  { value: "revenue", label: "Omzet tertinggi" },
  { value: "qty", label: "Paling banyak terjual" },
  { value: "profit", label: "Laba tertinggi" },
] as const;

interface ProductRow extends TopItemRow {
  /** null bila harga modal belum diisi — laba 100% akan menyesatkan. */
  profit: number | null;
  margin: number;
  revenueShare: number;
}

const byNumber = (a: number | string, b: number | string) => decimal(b).comparedTo(decimal(a));

export function ProductsTab({ items }: { items: TopItemRow[] }) {
  const [sort, setSort] = useState<Sort>("revenue");

  if (items.length === 0) {
    return (
      <Panel title="Produk terjual">
        <Empty />
      </Panel>
    );
  }

  const topRevenue = items[0].total_revenue;
  const rows: ProductRow[] = items.map((item) => {
    const unknownCost = Number(item.total_cost) === 0 && Number(item.total_revenue) !== 0;
    const profit = unknownCost ? null : subtractMoney(item.total_revenue, item.total_cost);
    return {
      ...item,
      profit,
      margin: profit === null ? 0 : share(profit, item.total_revenue),
      revenueShare: share(item.total_revenue, topRevenue),
    };
  });
  if (sort === "qty") rows.sort((a, b) => byNumber(a.total_qty, b.total_qty));
  if (sort === "profit") rows.sort((a, b) => byNumber(a.profit ?? -Infinity, b.profit ?? -Infinity));

  const profitCell = (row: ProductRow) =>
    row.profit === null ? (
      <span className="text-xs text-warning">Modal belum diisi</span>
    ) : (
      <span className={row.profit < 0 ? "text-destructive" : undefined}>{formatCurrency(row.profit)}</span>
    );

  return (
    <div className="flex flex-col gap-3">
      <FilterChips label="Urutkan produk" options={SORTS} value={sort} onChange={setSort} />
      <DataTable
        label="Produk terjual"
        rows={rows}
        rowKey={(r) => `${r.item_id}-${r.item_name}`}
        rowLabel={(r) => r.item_name}
        columns={[
          {
            key: "name",
            header: "Produk",
            className: "w-[34%]",
            cell: (r) => (
              <span className="block">
                <span className="block font-medium">{r.item_name}</span>
                <ShareBar percent={r.revenueShare} className="mt-1.5 max-w-xs" />
              </span>
            ),
          },
          { key: "qty", header: "Terjual", align: "right", cell: quantityWithUnit },
          {
            key: "revenue",
            header: "Omzet",
            align: "right",
            className: "font-semibold",
            cell: (r) => formatCurrency(r.total_revenue),
          },
          {
            key: "cost",
            header: "Modal",
            align: "right",
            from: "xl",
            className: "text-muted-foreground",
            cell: (r) => (r.profit === null ? "—" : formatCurrency(r.total_cost)),
          },
          { key: "profit", header: "Laba kotor", align: "right", cell: profitCell },
          {
            key: "margin",
            header: "Margin",
            align: "right",
            from: "lg",
            cell: (r) => (r.profit === null ? "—" : formatPercent(r.margin)),
          },
        ]}
        mobile={(r) => (
          <span className="flex items-start justify-between gap-3 text-sm">
            <span className="min-w-0">
              <span className="block truncate font-medium">{r.item_name}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {quantityWithUnit(r)} terjual{r.profit !== null && ` · margin ${formatPercent(r.margin)}`}
              </span>
            </span>
            <span className="shrink-0 text-right tabular-nums">
              <span className="block font-semibold">{formatCurrency(r.total_revenue)}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {r.profit === null ? profitCell(r) : <>Laba {profitCell(r)}</>}
              </span>
            </span>
          </span>
        )}
        footer={
          <>
            <span>
              {items.length === TOP_ITEMS_LIMIT
                ? `${TOP_ITEMS_LIMIT} produk beromzet tertinggi`
                : `${items.length} produk terjual`}
            </span>
            <span className="text-xs">
              Laba per produk = omzet − modal, belum dikurangi diskon nota dan pajak yang termasuk harga.
            </span>
          </>
        }
      />
    </div>
  );
}
