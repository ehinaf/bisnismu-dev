import { rangeDays, type DateRange } from "@/components/ui/date-range";
import { localIsoDate } from "@/lib/dates";
import { formatCurrency, formatPercent } from "@/lib/format";
import { decimal, subtractMoney, type Amount } from "@/lib/money";
import type { ProfitLossSummary } from "@/lib/types";

/** Bagian terhadap keseluruhan dalam persen (1 desimal), 0 bila pembaginya ≤ 0. */
export function share(part: Amount, whole: Amount): number {
  const total = decimal(whole);
  return total.greaterThan(0) ? decimal(part).dividedBy(total).times(100).toDecimalPlaces(1).toNumber() : 0;
}

/**
 * Pendapatan = penjualan tanpa pajak (pajak hanya titipan); HPP = selisihnya
 * dengan laba kotor — angka yang sama dengan perhitungan server.
 */
export function profitParts(pl: ProfitLossSummary): { revenue: number; cost: number } {
  const revenue = subtractMoney(pl.gross_sales, pl.total_taxes);
  return { revenue, cost: subtractMoney(revenue, pl.gross_profit) };
}

/**
 * Periode pembanding. Rentang yang mulai tanggal 1 (bulan berjalan / bulan penuh)
 * dibandingkan dengan tanggal yang sama bulan sebelumnya; selain itu dengan
 * rentang sepanjang sama tepat sebelumnya.
 */
export function previousRange(range: DateRange): DateRange {
  const [year, month, day] = range.from.split("-").map(Number);
  if (day === 1 && range.from !== range.to && range.from.slice(0, 7) === range.to.slice(0, 7)) {
    const toDay = Number(range.to.slice(8, 10));
    const fullMonth = toDay === new Date(year, month, 0).getDate();
    const previousLastDay = new Date(year, month - 1, 0).getDate();
    return {
      from: localIsoDate(new Date(year, month - 2, 1)),
      to: localIsoDate(new Date(year, month - 2, fullMonth ? previousLastDay : Math.min(toDay, previousLastDay))),
    };
  }
  const length = rangeDays(range);
  return {
    from: localIsoDate(new Date(year, month - 1, day - length)),
    to: localIsoDate(new Date(year, month - 1, day - 1)),
  };
}

export interface Delta {
  direction: "up" | "down" | "same";
  text: string;
  tone: "positive" | "negative" | "neutral";
}

/**
 * Perubahan terhadap periode sebelumnya. Persen hanya bermakna bila kedua angka
 * positif; selain itu (dari nol, atau rugi) yang ditampilkan selisihnya.
 */
export function compare(
  current: Amount,
  previous: Amount,
  { money = true, higherIsBetter = true }: { money?: boolean; higherIsBetter?: boolean } = {},
): Delta {
  const now = decimal(current);
  const before = decimal(previous);
  const diff = now.minus(before);
  if (diff.isZero()) return { direction: "same", text: "Sama", tone: "neutral" };

  const up = diff.greaterThan(0);
  const amount = diff.abs();
  const text =
    before.greaterThan(0) && now.greaterThanOrEqualTo(0)
      ? formatPercent(amount.dividedBy(before).times(100).toDecimalPlaces(1).toNumber())
      : money
        ? formatCurrency(amount.toNumber())
        : amount.toNumber().toLocaleString("id-ID");
  return { direction: up ? "up" : "down", text, tone: up === higherIsBetter ? "positive" : "negative" };
}
