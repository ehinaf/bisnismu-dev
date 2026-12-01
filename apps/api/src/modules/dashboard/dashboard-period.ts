import { addDays, nextDate, zonedDayStart, zonedParts } from "../../common/utils/business-time";
import type { DashboardPeriod } from "./dto/dashboard.dto";

/** Rentang tanggal lokal [from, to] beserta batas waktunya (until = eksklusif). */
export interface PeriodWindow {
  from: string;
  to: string;
  start: Date;
  until: Date;
}

export interface ComparisonWindow extends PeriodWindow {
  key: "yesterday" | "last_week" | "previous_week" | "previous_month";
}

const window = (from: string, to: string, timeZone: string, until?: Date): PeriodWindow => ({
  from,
  to,
  start: zonedDayStart(from, timeZone),
  until: until ?? zonedDayStart(nextDate(to), timeZone),
});

/**
 * Periode berjalan dan pembandingnya. Pembanding dipotong pada JAM YANG SAMA:
 * pukul 10 pagi dibandingkan dengan penjualan sampai pukul 10 kemarin, bukan
 * sehari penuh (yang membuat setiap pagi tampak turun).
 */
export function periodWindows(period: DashboardPeriod, now: Date, timeZone: string) {
  const today = zonedParts(now, timeZone).date;
  const elapsed = now.getTime() - zonedDayStart(today, timeZone).getTime();
  const sameTimeOn = (date: string) => new Date(zonedDayStart(date, timeZone).getTime() + elapsed);
  const shifted = (key: ComparisonWindow["key"], from: string, to: string): ComparisonWindow => ({
    key,
    ...window(from, to, timeZone, sameTimeOn(to)),
  });

  if (period === "today") {
    return {
      today,
      current: window(today, today, timeZone),
      comparisons: [
        shifted("yesterday", addDays(today, -1), addDays(today, -1)),
        shifted("last_week", addDays(today, -7), addDays(today, -7)),
      ],
    };
  }
  if (period === "week") {
    return {
      today,
      current: window(addDays(today, -6), today, timeZone),
      comparisons: [shifted("previous_week", addDays(today, -13), addDays(today, -7))],
    };
  }

  const monthStart = `${today.slice(0, 7)}-01`;
  const lastOfPrevious = addDays(monthStart, -1);
  const previousStart = `${lastOfPrevious.slice(0, 7)}-01`;
  const sameDay = `${lastOfPrevious.slice(0, 7)}-${today.slice(8)}`;
  // 31 Maret vs Februari: tanggalnya tidak ada → bulan lalu dihitung penuh.
  const comparison: ComparisonWindow =
    sameDay > lastOfPrevious
      ? { key: "previous_month", ...window(previousStart, lastOfPrevious, timeZone) }
      : shifted("previous_month", previousStart, sameDay);
  return { today, current: window(monthStart, today, timeZone), comparisons: [comparison] };
}

/** Semua tanggal dalam rentang, inklusif. */
export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}
