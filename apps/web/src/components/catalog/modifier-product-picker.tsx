"use client";

import { useMemo, useState } from "react";
import { SearchX } from "lucide-react";
import { SearchInput } from "@/components/ui/search-input";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface PickableProduct {
  id: string;
  name: string;
  category: string | null;
  base_price: string;
  pricing_type: string;
}

/** Daftar centang produk pemakai grup: cari, pilih semua hasil, kosongkan. */
export function ModifierProductPicker({
  products,
  selected,
  onChange,
}: {
  products: PickableProduct[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  const [query, setQuery] = useState("");
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q) || p.category?.toLowerCase().includes(q));
  }, [products, query]);
  const allVisibleSelected = visible.length > 0 && visible.every((p) => selected.has(p.id));

  function toggle(id: string, on: boolean) {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    onChange(next);
  }

  function toggleVisible() {
    const next = new Set(selected);
    for (const p of visible) {
      if (allVisibleSelected) next.delete(p.id);
      else next.add(p.id);
    }
    onChange(next);
  }

  if (products.length === 0) {
    return <p className="text-sm text-muted-foreground">Belum ada produk. Tambahkan produk dulu di menu Produk.</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={query} onChange={setQuery} label="Cari produk" placeholder="Cari produk atau kategori…" className="min-w-0 flex-1" shortcut={false} />
        <button type="button" onClick={toggleVisible} className="h-10 rounded-md px-2 text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {allVisibleSelected ? "Lepas semua" : query.trim() ? `Pilih ${visible.length} hasil` : "Pilih semua"}
        </button>
      </div>
      {visible.length === 0 ? (
        <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <SearchX aria-hidden className="h-4 w-4" /> Tidak ada produk yang cocok.
        </p>
      ) : (
        <ul className="max-h-64 divide-y divide-border overflow-y-auto overscroll-contain rounded-xl border border-border">
          {visible.map((p) => {
            const checked = selected.has(p.id);
            return (
              <li key={p.id}>
                <label className={cn("flex cursor-pointer items-center gap-3 px-3 py-2 transition-colors hover:bg-muted/50", checked && "bg-primary/5")}>
                  <input type="checkbox" className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]" checked={checked} onChange={(e) => toggle(p.id, e.target.checked)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{p.category ?? "Tanpa kategori"}</span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {p.pricing_type === "open" ? "Harga bebas" : formatCurrency(p.base_price)}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
