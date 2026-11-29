"use client";

import { Check, Circle, TriangleAlert } from "lucide-react";
import { ProductCard } from "@/components/product-card";
import type { TileStock } from "@/lib/pos-stock";
import type { CatalogItem } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface ChecklistEntry {
  label: string;
  /** done = terisi; todo = belum (opsional); warn = perlu perhatian. */
  state: "done" | "todo" | "warn";
  hint?: string;
}

const ICON = {
  done: <Check aria-hidden className="h-3.5 w-3.5 text-success" strokeWidth={3} />,
  todo: <Circle aria-hidden className="h-3.5 w-3.5 text-muted-foreground/60" />,
  warn: <TriangleAlert aria-hidden className="h-3.5 w-3.5 text-warning" />,
};

const STATE_LABEL = { done: "sudah", todo: "belum", warn: "perlu dicek" } as const;

/**
 * Pratinjau kartu produk persis seperti di layar kasir + daftar kelengkapan,
 * supaya pengguna langsung paham akibat tiap isian.
 */
export function ItemPreview({
  item,
  stock,
  categoryName,
  checklist,
  hiddenFromPos,
}: {
  item: CatalogItem;
  stock: TileStock | null;
  categoryName?: string;
  checklist: ChecklistEntry[];
  /** Mis. bahan baku tanpa harga jual. */
  hiddenFromPos?: string | null;
}) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Tampilan di kasir</p>
        {/* inert: kartu hanya pratinjau, tidak bisa difokus/diklik. */}
        <div inert className="pointer-events-none mx-auto grid w-full max-w-[13rem] select-none" aria-hidden>
          <ProductCard item={item} stock={stock} categoryName={categoryName} onAdd={() => undefined} />
        </div>
        {hiddenFromPos && <p className="text-center text-xs text-muted-foreground">{hiddenFromPos}</p>}
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Kelengkapan</p>
        <ul className="flex flex-col gap-2">
          {checklist.map((entry) => (
            <li key={entry.label} className="flex items-start gap-2 text-sm">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">{ICON[entry.state]}</span>
              <span className="min-w-0">
                <span className={cn("block leading-5", entry.state === "done" && "text-muted-foreground")}>
                  {entry.label}
                  <span className="sr-only"> ({STATE_LABEL[entry.state]})</span>
                </span>
                {entry.hint && entry.state !== "done" && (
                  <span className={cn("block text-xs", entry.state === "warn" ? "text-warning" : "text-muted-foreground")}>{entry.hint}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
