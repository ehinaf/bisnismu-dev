"use client";

import { useMemo, useState } from "react";
import { formatCurrency } from "@/lib/format";
import { localIsoDate } from "@/lib/dates";
import { addMoney, decimal } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { DailySalesRow } from "@/lib/types";
import type { DateRange } from "@/components/ui/date-range";

// Di atas ini batang harian terlalu tipis untuk dibaca → digabung per bulan.
const MAX_DAILY_BARS = 62;

interface Bar {
  key: string;
  /** Label pendek di sumbu. */
  tick: string;
  /** Label lengkap di keterangan. */
  title: string;
  amount: number;
  count: number;
}

const compact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

const toDate = (iso: string) => new Date(`${iso}T00:00:00`);

/** Semua hari dalam rentang (termasuk yang nihil) supaya sumbu waktu jujur. */
function buildBars(rows: DailySalesRow[], { from, to }: DateRange): { bars: Bar[]; monthly: boolean } {
  const byDay = new Map(rows.map((r) => [r.sales_date.slice(0, 10), r]));
  const days: string[] = [];
  for (const d = toDate(from); localIsoDate(d) <= to; d.setDate(d.getDate() + 1)) days.push(localIsoDate(d));

  const monthly = days.length > MAX_DAILY_BARS;
  const groups = new Map<string, string[]>();
  for (const day of days) {
    const key = monthly ? day.slice(0, 7) : day;
    const group = groups.get(key);
    if (group) group.push(day);
    else groups.set(key, [day]);
  }

  const bars = [...groups].map(([key, groupDays]) => {
    const found = groupDays.map((d) => byDay.get(d)).filter((r) => r !== undefined);
    const date = toDate(groupDays[0]);
    return {
      key,
      tick: date.toLocaleDateString("id-ID", monthly ? { month: "short" } : { day: "numeric", month: "short" }),
      title: date.toLocaleDateString(
        "id-ID",
        monthly ? { month: "long", year: "numeric" } : { weekday: "long", day: "numeric", month: "long" },
      ),
      amount: addMoney(...found.map((r) => r.gross_sales)),
      count: found.reduce((sum, r) => sum + r.transaction_count, 0),
    };
  });
  return { bars, monthly };
}

/** Batas atas sumbu yang "bulat" tapi tidak terlalu longgar di atas batang tertinggi. */
function niceMax(value: number): number {
  if (value <= 0) return 0;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * magnitude >= value) ?? 10;
  return step * magnitude;
}

// Satu seri (penjualan bersih), jadi tanpa legenda — judul kartu yang menamai.
// Nilai negatif (hari yang refund-nya lebih besar) digambar di bawah garis nol.
export function DailySalesChart({ rows, range }: { rows: DailySalesRow[]; range: DateRange }) {
  const [active, setActive] = useState<number | null>(null);
  const { bars, monthly } = useMemo(() => buildBars(rows, range), [rows, range]);

  const top = niceMax(Math.max(0, ...bars.map((b) => b.amount)));
  const bottom = niceMax(Math.max(0, ...bars.map((b) => -b.amount)));
  const span = top + bottom || 1;
  const zero = (bottom / span) * 100; // posisi garis nol dari bawah, persen
  const best = bars.reduce<Bar | null>((max, b) => (b.amount > (max?.amount ?? 0) ? b : max), null);
  const average = bars.length ? decimal(addMoney(...bars.map((b) => b.amount))).dividedBy(bars.length) : decimal(0);
  const current = active === null ? null : bars[active];
  const ticks = [top, top / 2, 0, ...(bottom ? [-bottom] : [])].filter((v, i, all) => all.indexOf(v) === i);
  // Label sumbu-x dijarangkan: maksimal ±6 supaya tidak bertabrakan di ponsel.
  const every = Math.max(1, Math.ceil(bars.length / 6));
  // Di layar sempit (< sm) hanya muat ±4 label.
  const everyNarrow = Math.max(1, Math.ceil(bars.length / 4));

  function onKey(e: React.KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const step = e.key === "ArrowRight" ? 1 : -1;
    setActive((i) => Math.min(bars.length - 1, Math.max(0, (i ?? (step > 0 ? -1 : bars.length)) + step)));
  }

  return (
    <div className="flex flex-col gap-3">
      <p aria-live="polite" className="min-h-10 text-sm text-muted-foreground">
        {current ? (
          <>
            <span className="block text-base font-semibold tabular-nums text-foreground">
              {formatCurrency(current.amount)}
            </span>
            {current.title} · {current.count} transaksi
          </>
        ) : best ? (
          <>
            <span className="block text-base font-semibold tabular-nums text-foreground">
              {formatCurrency(average.toDecimalPlaces(0).toNumber())}
              <span className="text-sm font-normal text-muted-foreground"> rata-rata per {monthly ? "bulan" : "hari"}</span>
            </span>
            Tertinggi {formatCurrency(best.amount)} · {best.title}
          </>
        ) : (
          "Belum ada penjualan pada rentang ini."
        )}
      </p>

      <div className="flex gap-2">
        <div aria-hidden className="relative h-52 w-12 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
          {ticks.map((value) => (
            <span
              key={value}
              className="absolute right-0 translate-y-1/2"
              style={{ bottom: `${zero + (value / span) * 100}%` }}
            >
              {compact.format(value)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            tabIndex={0}
            role="group"
            aria-label={`Grafik penjualan per ${monthly ? "bulan" : "hari"}. Panah kiri dan kanan untuk membaca tiap batang.`}
            onKeyDown={onKey}
            onMouseLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            className="relative h-52 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {ticks.map((value) => (
              <span
                key={value}
                aria-hidden
                className={cn("absolute inset-x-0 border-t", value === 0 ? "border-muted-foreground/40" : "border-border/60")}
                style={{ bottom: `${zero + (value / span) * 100}%` }}
              />
            ))}
            <div className="absolute inset-0 flex items-stretch gap-0.5">
              {bars.map((bar, i) => {
                const height = (Math.abs(bar.amount) / span) * 100;
                const negative = bar.amount < 0;
                return (
                  <div
                    key={bar.key}
                    // Area sentuh selebar kolom penuh, bukan hanya batangnya.
                    onMouseEnter={() => setActive(i)}
                    onClick={() => setActive(i)}
                    className={cn("relative min-w-0 flex-1 rounded-sm", active === i && "bg-muted/60")}
                  >
                    {bar.amount !== 0 && (
                      <span
                        className={cn(
                          "absolute left-1/2 w-full max-w-6 -translate-x-1/2",
                          negative ? "rounded-b bg-destructive" : "rounded-t bg-primary",
                          active !== null && active !== i && "opacity-50",
                        )}
                        style={{
                          height: `max(${height}%, 2px)`,
                          ...(negative ? { top: `${100 - zero}%` } : { bottom: `${zero}%` }),
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div aria-hidden className="mt-1.5 flex gap-0.5 text-[11px] text-muted-foreground">
            {bars.map((bar, i) => (
              <span key={bar.key} className="relative h-4 min-w-0 flex-1">
                {(i % every === 0 || i % everyNarrow === 0) && (
                  <span
                    className={cn(
                      "absolute whitespace-nowrap",
                      i % everyNarrow !== 0 && "max-sm:hidden",
                      i % every !== 0 && "sm:hidden",
                      i === 0 ? "left-0" : i >= bars.length - every / 2 ? "right-0" : "left-1/2 -translate-x-1/2",
                    )}
                  >
                    {bar.tick}
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
