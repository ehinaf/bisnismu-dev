"use client";

import { useState } from "react";
import { daysAgoIso, localIsoDate, monthStartIso, todayIso } from "@/lib/dates";
import { Input } from "@/components/ui/input";
import { ScrollFade } from "@/components/ui/scroll-fade";
import { cn } from "@/lib/utils";

export interface DateRange {
  from: string;
  to: string;
}

export interface DatePreset {
  label: string;
  range: () => DateRange;
}

const today = (): DateRange => ({ from: todayIso(), to: todayIso() });

export const DATE_PRESETS = {
  today: { label: "Hari ini", range: today },
  yesterday: { label: "Kemarin", range: () => ({ from: daysAgoIso(1), to: daysAgoIso(1) }) },
  // Rentang inklusif: 7 hari = hari ini + 6 hari sebelumnya.
  week: { label: "7 hari", range: () => ({ from: daysAgoIso(6), to: todayIso() }) },
  month: { label: "30 hari", range: () => ({ from: daysAgoIso(29), to: todayIso() }) },
  thisMonth: { label: "Bulan ini", range: () => ({ from: monthStartIso(), to: todayIso() }) },
  lastMonth: {
    label: "Bulan lalu",
    range: () => {
      const now = new Date();
      return {
        from: localIsoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        to: localIsoDate(new Date(now.getFullYear(), now.getMonth(), 0)),
      };
    },
  },
} satisfies Record<string, DatePreset>;

function format(iso: string, withYear = true) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    ...(withYear && { year: "numeric" }),
  });
}

/** "1 – 30 Nov 2026" ringkas untuk judul & keterangan. */
export function rangeLabel({ from, to }: DateRange): string {
  if (from === to) return format(from);
  return `${format(from, from.slice(0, 4) !== to.slice(0, 4))} – ${format(to)}`;
}

/** Jumlah hari kalender dalam rentang, inklusif. */
export function rangeDays({ from, to }: DateRange): number {
  const diff = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Math.max(1, Math.round(diff / 86_400_000) + 1);
}

export function DateRangeFilter({
  value,
  onChange,
  presets,
  idPrefix,
  allowFuture = false,
}: {
  value: DateRange;
  onChange: (range: DateRange) => void;
  presets: DatePreset[];
  idPrefix: string;
  allowFuture?: boolean;
}) {
  const max = allowFuture ? undefined : todayIso();
  // Dua preset bisa menghasilkan rentang yang sama (mis. "30 hari" dan "Bulan
  // ini" di tanggal 30) — yang ditandai hanya yang diklik, atau yang pertama.
  const [picked, setPicked] = useState<string | null>(null);
  const matching = presets.filter((preset) => {
    const range = preset.range();
    return range.from === value.from && range.to === value.to;
  });
  const activeLabel = (matching.find((p) => p.label === picked) ?? matching[0])?.label;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ScrollFade label="Rentang cepat" activeKey={activeLabel} className="max-w-full gap-1.5">
        {presets.map((preset) => {
          const active = preset.label === activeLabel;
          return (
            <button
              key={preset.label}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setPicked(preset.label);
                onChange(preset.range());
              }}
              className={cn(
                "h-10 shrink-0 rounded-xl border px-3.5 text-sm font-medium transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "border-primary bg-primary/5 text-primary"
                  : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
              )}
            >
              {preset.label}
            </button>
          );
        })}
      </ScrollFade>
      <div className="flex w-full items-center gap-2 sm:w-auto">
        <Input
          id={`${idPrefix}-from`}
          type="date"
          aria-label="Dari tanggal"
          value={value.from}
          max={value.to || max}
          onChange={(e) => e.target.value && onChange({ from: e.target.value, to: value.to })}
          className="min-w-0 rounded-xl sm:w-40"
        />
        <span aria-hidden className="text-muted-foreground">
          –
        </span>
        <Input
          id={`${idPrefix}-to`}
          type="date"
          aria-label="Sampai tanggal"
          value={value.to}
          min={value.from}
          max={max}
          onChange={(e) => e.target.value && onChange({ from: value.from, to: e.target.value })}
          className="min-w-0 rounded-xl sm:w-40"
        />
      </div>
    </div>
  );
}
