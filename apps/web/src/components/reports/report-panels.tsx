import Link from "next/link";
import { formatCurrency, formatPercent } from "@/lib/format";
import { addMoney, subtractMoney } from "@/lib/money";
import { profitParts, share } from "@/lib/reports";
import { formatQuantity } from "@/lib/stock";
import { cn } from "@/lib/utils";
import type { PaymentMethodRow, ProfitLossSummary, TopItemRow } from "@/lib/types";

export function Panel({
  title,
  hint,
  action,
  className,
  children,
}: {
  title: string;
  hint?: string;
  /** Tautan kecil di kanan judul, mis. "Lihat semua". */
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("flex flex-col rounded-2xl border border-border bg-card p-4 sm:p-5", className)}>
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{title}</h2>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

const LINK =
  "shrink-0 rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function PanelButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={LINK}>
      {children}
    </button>
  );
}

export function PanelLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={LINK}>
      {children}
    </Link>
  );
}

export const Empty = ({ children = "Belum ada penjualan pada rentang ini." }: { children?: React.ReactNode }) => (
  <p className="text-sm text-muted-foreground">{children}</p>
);

export function ShareRow({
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
        <ShareBar percent={percent} className="mt-1.5" />
        <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
      </div>
    </li>
  );
}

export function ShareBar({ percent, className }: { percent: number; className?: string }) {
  return (
    <span aria-hidden className={cn("block h-1.5 overflow-hidden rounded-full bg-muted", className)}>
      <span
        className="block h-full rounded-full bg-primary"
        style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
      />
    </span>
  );
}

export const quantityWithUnit = (item: TopItemRow) =>
  [formatQuantity(item.total_qty), item.unit_symbol].filter(Boolean).join(" ");

export function TopItemsList({ items }: { items: TopItemRow[] }) {
  if (items.length === 0) return <Empty />;
  // Baris sudah diurutkan server menurut omzet.
  const top = items[0].total_revenue;
  return (
    <ol className="flex flex-col gap-3">
      {items.map((item, i) => (
        <ShareRow
          key={`${item.item_id}-${item.item_name}`}
          rank={i + 1}
          label={item.item_name}
          detail={`${quantityWithUnit(item)} terjual`}
          value={formatCurrency(item.total_revenue)}
          percent={share(item.total_revenue, top)}
        />
      ))}
    </ol>
  );
}

export function PaymentMethodList({ methods }: { methods: PaymentMethodRow[] }) {
  if (methods.length === 0) return <Empty />;
  const total = addMoney(...methods.map((m) => m.total_amount));
  const credit = addMoney(...methods.filter((m) => m.channel_type === "receivable").map((m) => m.total_amount));
  return (
    <>
      <ul className="flex flex-col gap-3">
        {methods.map((m) => {
          const percent = share(m.total_amount, total);
          const isCredit = m.channel_type === "receivable";
          return (
            <ShareRow
              key={`${m.channel_type}-${m.channel_name}`}
              label={m.channel_name}
              detail={[
                `${m.transaction_count} pembayaran`,
                formatPercent(percent),
                m.channel_type === "cash" && "setelah kembalian",
                isCredit && "belum diterima saat transaksi",
              ]
                .filter(Boolean)
                .join(" · ")}
              value={formatCurrency(m.total_amount)}
              percent={percent}
            />
          );
        })}
      </ul>
      <dl className="mt-4 flex flex-col gap-1 border-t border-border pt-3 text-sm">
        <div className="flex justify-between gap-3 font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatCurrency(total)}</dd>
        </div>
        {credit !== 0 && (
          <div className="flex justify-between gap-3 text-muted-foreground">
            <dt>Diterima (tanpa kasbon)</dt>
            <dd className="tabular-nums">{formatCurrency(subtractMoney(total, credit))}</dd>
          </div>
        )}
      </dl>
    </>
  );
}

export interface ProfitLine {
  label: string;
  value: number | string;
  previous?: number | string;
  minus?: boolean;
  total?: boolean;
  /** Untuk pembanding: biaya yang naik = buruk. */
  higherIsBetter?: boolean;
}

export function profitLines(pl: ProfitLossSummary, previous?: ProfitLossSummary | null): ProfitLine[] {
  const now = profitParts(pl);
  const before = previous ? profitParts(previous) : null;
  return [
    { label: "Total penjualan", value: pl.gross_sales, previous: previous?.gross_sales },
    {
      label: "Pajak (bukan pendapatan)",
      value: pl.total_taxes,
      previous: previous?.total_taxes,
      minus: true,
      higherIsBetter: false,
    },
    { label: "Harga pokok (HPP)", value: now.cost, previous: before?.cost, minus: true, higherIsBetter: false },
    { label: "Laba kotor", value: pl.gross_profit, previous: previous?.gross_profit, total: true },
    {
      label: "Pengeluaran",
      value: pl.total_expenses,
      previous: previous?.total_expenses,
      minus: true,
      higherIsBetter: false,
    },
    { label: "Laba bersih", value: pl.net_profit, previous: previous?.net_profit, total: true },
  ];
}

export const signedAmount = (value: number | string, minus?: boolean) =>
  `${minus && Number(value) > 0 ? "− " : ""}${formatCurrency(value)}`;

/** Laba rugi ringkas satu kolom (tab Ringkasan). */
export function ProfitSummaryList({ profitLoss }: { profitLoss: ProfitLossSummary }) {
  return (
    <dl className="flex flex-col text-sm">
      {profitLines(profitLoss).map((line) => (
        <div
          key={line.label}
          className={cn(
            "flex items-center justify-between gap-3 py-2",
            line.total ? "border-t border-border font-semibold" : "text-muted-foreground",
          )}
        >
          <dt>{line.label}</dt>
          <dd
            className={cn(
              "tabular-nums",
              !line.total && "text-foreground",
              Number(line.value) < 0 && "text-destructive",
            )}
          >
            {signedAmount(line.value, line.minus)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
