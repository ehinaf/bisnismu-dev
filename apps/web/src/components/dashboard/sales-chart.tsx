"use client";

import { useState } from "react";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface SalesBar {
  key: string;
  /** Label pendek di sumbu. */
  tick: string;
  /** Label lengkap di keterangan. */
  title: string;
  value: number;
  count: number;
  /** Pembanding (abu-abu) — ada hanya bila grafik membandingkan. */
  compare?: number;
}

const compact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

/** Batas atas sumbu yang "bulat": 1, 2, 2,5, atau 5 × pangkat sepuluh. */
function niceCeil(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 2.5, 5, 10].map((m) => m * power).find((v) => v >= value)!;
}

/**
 * Grafik batang penjualan. Dengan pembanding: batang berwarna = periode ini,
 * batang abu-abu = pembanding (penekanan, bukan dua warna setara), disertai
 * legenda. Nilai tiap batang terbaca lewat sentuh/arah panah dan tabel tersembunyi.
 */
export function SalesChart({
  bars,
  label,
  idle,
  seriesLabel,
  compareLabel,
}: {
  bars: SalesBar[];
  label: string;
  /** Keterangan saat tidak ada batang yang dipilih. */
  idle: React.ReactNode;
  seriesLabel: string;
  compareLabel?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  // Penjualan harian bisa negatif (hanya refund) — digambar 0 di grafik, angkanya tetap benar di keterangan.
  const top = niceCeil(Math.max(0, ...bars.flatMap((b) => [b.value, b.compare ?? 0])));
  const current = active === null ? null : bars[active];
  // Maksimal ±5 label supaya tidak bertabrakan di ponsel.
  const every = Math.max(1, Math.ceil(bars.length / 5));
  const height = (value: number) => `${(Math.max(0, value) / top) * 100}%`;

  function onKey(e: React.KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const step = e.key === "ArrowRight" ? 1 : -1;
    setActive((i) => Math.min(bars.length - 1, Math.max(0, (i ?? (step > 0 ? -1 : bars.length)) + step)));
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <p aria-live="polite" className="min-h-10 text-sm text-muted-foreground">
          {current ? (
            <>
              <span className="block text-base font-semibold tabular-nums text-foreground">
                {formatCurrency(current.value)}
              </span>
              {current.title} · {current.count} transaksi
              {compareLabel && ` · ${compareLabel} ${formatCurrency(current.compare ?? 0)}`}
            </>
          ) : (
            idle
          )}
        </p>
        {compareLabel && (
          <ul className="flex gap-4 text-xs text-muted-foreground">
            <li className="flex items-center gap-1.5">
              <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-primary" /> {seriesLabel}
            </li>
            <li className="flex items-center gap-1.5">
              <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-muted-foreground/35" /> {compareLabel}
            </li>
          </ul>
        )}
      </div>

      <div className="flex gap-2">
        <div aria-hidden className="relative h-44 w-11 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
          {[top, top / 2, 0].map((value) => (
            <span key={value} className="absolute right-0 translate-y-1/2" style={{ bottom: height(value) }}>
              {compact.format(value)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            tabIndex={0}
            role="group"
            aria-label={`${label}. Panah kiri dan kanan untuk membaca tiap batang.`}
            onKeyDown={onKey}
            onMouseLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            className="relative h-44 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {[top, top / 2, 0].map((value) => (
              <span
                key={value}
                aria-hidden
                className={cn("absolute inset-x-0 border-t", value === 0 ? "border-muted-foreground/40" : "border-border/60")}
                style={{ bottom: height(value) }}
              />
            ))}
            <div aria-hidden className="absolute inset-0 flex items-stretch gap-0.5">
              {bars.map((bar, i) => (
                <div
                  key={bar.key}
                  // Area sentuh selebar kolom penuh, bukan hanya batangnya.
                  onMouseEnter={() => setActive(i)}
                  onClick={() => setActive(i)}
                  className={cn("flex min-w-0 flex-1 items-end justify-center gap-px rounded-sm", active === i && "bg-muted/60")}
                >
                  {compareLabel && (
                    <span
                      className="w-1/2 max-w-3 rounded-t bg-muted-foreground/35"
                      style={{ height: bar.compare ? `max(${height(bar.compare)}, 2px)` : 0 }}
                    />
                  )}
                  <span
                    className={cn("rounded-t bg-primary", compareLabel ? "w-1/2 max-w-3" : "w-full max-w-6")}
                    style={{ height: bar.value > 0 ? `max(${height(bar.value)}, 2px)` : 0 }}
                  />
                </div>
              ))}
            </div>
          </div>
          <div aria-hidden className="mt-1.5 flex gap-0.5 text-[11px] text-muted-foreground">
            {bars.map((bar, i) => (
              <span key={bar.key} className="relative h-4 min-w-0 flex-1">
                {i % every === 0 && (
                  <span
                    className={cn(
                      "absolute whitespace-nowrap",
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

      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th>Waktu</th>
            <th>{seriesLabel}</th>
            {compareLabel && <th>{compareLabel}</th>}
          </tr>
        </thead>
        <tbody>
          {bars.map((bar) => (
            <tr key={bar.key}>
              <td>{bar.title}</td>
              <td>{formatCurrency(bar.value)}</td>
              {compareLabel && <td>{formatCurrency(bar.compare ?? 0)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
