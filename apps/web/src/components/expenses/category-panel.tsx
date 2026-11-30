"use client";

import { useState } from "react";
import type { CategorySummary } from "@/lib/expenses";
import { formatCurrency, formatPercent } from "@/lib/format";
import { share } from "@/lib/reports";
import { cn } from "@/lib/utils";

// Di bawah xl panel berada di atas daftar — cukup tampilkan yang terbesar
// supaya daftar tidak terdorong jauh ke bawah.
const COLLAPSED = 3;

export function CategoryPanel({
  categories,
  total,
  active,
  onSelect,
  className,
}: {
  categories: CategorySummary[];
  total: number;
  /** key kategori terpilih, atau "all". */
  active: string;
  onSelect: (key: string) => void;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section
      aria-label="Pengeluaran per kategori"
      className={cn("rounded-2xl border border-border bg-card p-4", className)}
    >
      <h2 className="text-base font-semibold">Per kategori</h2>
      <p className="mb-2 text-xs text-muted-foreground">Klik untuk menyaring daftar</p>
      <ul className="grid gap-x-3 gap-y-0.5 sm:grid-cols-3 xl:grid-cols-1">
        {categories.map((c, index) => {
          const percent = share(c.total, total);
          const selected = active === c.key;
          return (
            <li key={c.key} className={cn(!expanded && index >= COLLAPSED && !selected && "hidden xl:block")}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(selected ? "all" : c.key)}
                className={cn(
                  "w-full rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected ? "border-primary bg-primary/5" : "border-transparent hover:bg-muted/60",
                )}
              >
                <span className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate font-medium">{c.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(c.total)}</span>
                </span>
                <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
                </span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {c.count} catatan · {formatPercent(percent)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {categories.length > COLLAPSED && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="mt-2 min-h-9 w-full rounded-lg text-sm font-medium text-primary hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring xl:hidden"
        >
          {expanded ? "Ringkas" : `Tampilkan semua (${categories.length})`}
        </button>
      )}
    </section>
  );
}
