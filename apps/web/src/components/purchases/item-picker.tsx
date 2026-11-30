"use client";

import { forwardRef, useId, useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { needsRestock, rowLabel } from "@/lib/purchases";
import { formatQuantity } from "@/lib/stock";
import { cn } from "@/lib/utils";
import type { InventoryRow } from "@/lib/types";

const MAX_RESULTS = 8;

/**
 * Cari barang untuk PO sambil mengetik (nama, SKU, barcode). Tiap hasil
 * menunjukkan stok & batas minimum di outlet tujuan. ↑↓ memilih, Enter menambah.
 */
export const ItemPicker = forwardRef<
  HTMLInputElement,
  {
    rows: InventoryRow[];
    /** Kunci `item:varian` yang sudah ada di PO. */
    added: ReadonlySet<string>;
    disabled?: boolean;
    onPick: (row: InventoryRow) => void;
  }
>(function ItemPicker({ rows, added, disabled, onPick }, ref) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = q
      ? rows.filter((r) => [r.item_name, r.variant_name, r.sku, r.barcode].some((v) => v?.toLowerCase().includes(q)))
      : // Tanpa kata kunci: yang perlu restok dulu — itu yang biasanya dicari.
        [...rows].sort((a, b) => Number(needsRestock(b)) - Number(needsRestock(a)));
    // Barcode persis di urutan pertama supaya scan + Enter langsung tepat.
    const exact = matched.findIndex((r) => r.barcode && r.barcode.toLowerCase() === q);
    if (exact > 0) matched.unshift(...matched.splice(exact, 1));
    return matched.slice(0, MAX_RESULTS);
  }, [rows, query]);

  function pick(row: InventoryRow) {
    onPick(row);
    setQuery("");
    setActive(0);
  }

  const showList = open && !disabled;

  return (
    <div className="relative">
      <Search
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
      />
      <input
        ref={ref}
        type="search"
        role="combobox"
        aria-label="Cari barang untuk ditambahkan"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        disabled={disabled}
        placeholder={disabled ? "Pilih outlet tujuan dulu" : "Cari nama, SKU, atau scan barcode untuk menambah barang…"}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(i + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            const row = results[active];
            if (row && open) pick(row);
          } else if (e.key === "Escape" && (query || open)) {
            e.preventDefault();
            e.stopPropagation();
            if (query) setQuery("");
            else setOpen(false);
          }
        }}
        className="h-11 w-full rounded-xl border border-input bg-card pl-10 pr-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Hasil pencarian barang"
          className="dropdown-pop absolute inset-x-0 top-full z-30 mt-1.5 max-h-80 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-lg"
        >
          {results.length === 0 ? (
            <li className="px-3 py-3 text-sm text-muted-foreground">
              {rows.length === 0
                ? "Belum ada barang yang melacak stok di outlet ini."
                : "Tidak ada barang yang cocok. Hanya barang yang melacak stok yang bisa dibeli lewat PO."}
            </li>
          ) : (
            results.map((row, index) => {
              const inOrder = added.has(`${row.item_id}:${row.variant_id ?? ""}`);
              const low = needsRestock(row);
              const empty = Number(row.quantity_on_hand) <= 0;
              return (
                <li
                  key={row.id}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  // mousedown supaya input tidak kehilangan fokus sebelum klik terbaca.
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(row);
                  }}
                  onMouseEnter={() => setActive(index)}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm",
                    index === active && "bg-muted",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{rowLabel(row)}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      Stok {formatQuantity(row.quantity_on_hand)} {row.unit_symbol ?? ""}
                      {Number(row.reorder_level) > 0 && ` · min ${formatQuantity(row.reorder_level)}`}
                      {row.sku && ` · ${row.sku}`}
                    </span>
                  </span>
                  {inOrder ? (
                    <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                      <Check aria-hidden className="h-3.5 w-3.5" /> Di PO
                    </span>
                  ) : (
                    low && (
                      <Badge variant={empty ? "danger" : "warning"} className="shrink-0">
                        {empty ? "Habis" : "Perlu restok"}
                      </Badge>
                    )
                  )}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
});
