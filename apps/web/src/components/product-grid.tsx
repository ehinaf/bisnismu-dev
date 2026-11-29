import { PackageOpen } from "lucide-react";
import { ProductCard } from "@/components/product-card";
import { tileStock, type stockTotals } from "@/lib/pos-stock";
import type { CatalogItem } from "@/lib/types";

// Jumlah kolom mengikuti lebar area produk, bukan lebar layar — area ini
// menyempit saat sidebar dan kolom keranjang tampil di layar besar.
const GRID_CLASS = "grid grid-cols-[repeat(auto-fill,minmax(8.25rem,1fr))] gap-2.5";

export function ProductGrid({
  items,
  onAdd,
  loading = false,
  stock = null,
  cartQuantities,
}: {
  items: CatalogItem[];
  onAdd: (item: CatalogItem) => void;
  loading?: boolean;
  /** null = stok belum dimuat/gagal → tile tanpa info stok (server tetap memeriksa). */
  stock?: ReturnType<typeof stockTotals> | null;
  /** Jumlah per item_id yang sudah di keranjang. */
  cartQuantities?: Map<string, number>;
}) {
  if (loading) {
    return (
      <div className={GRID_CLASS} aria-busy="true">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="h-12 animate-pulse bg-muted" />
            <div className="flex flex-col gap-2 p-3">
              <div className="h-3.5 w-3/4 animate-pulse rounded bg-muted" />
              <div className="h-3.5 w-1/2 animate-pulse rounded bg-muted" />
              <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border py-16 text-center">
        <PackageOpen className="h-10 w-10 text-muted-foreground/50" />
        <p className="text-sm text-muted-foreground">Tidak ada produk yang cocok.</p>
      </div>
    );
  }

  return (
    <div className={GRID_CLASS}>
      {items.map((item) => {
        const inCart = cartQuantities?.get(item.id) ?? 0;
        return <ProductCard key={item.id} item={item} onAdd={onAdd} inCart={inCart} stock={tileStock(item, stock, inCart)} />;
      })}
    </div>
  );
}
