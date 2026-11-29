import { PackageOpen } from "lucide-react";
import { ProductCard } from "@/components/product-card";
import { tileStock, type stockTotals } from "@/lib/pos-stock";
import type { CatalogItem } from "@/lib/types";
import { cn } from "@/lib/utils";

// Jumlah kolom mengikuti lebar area produk (auto-fill), tapi lebar minimum tile
// naik di layar lebar supaya kolom tidak terus bertambah dan tile tetap besar.
// 1024px (lg) tetap rapat: area produk menyempit karena kolom keranjang tampil.
const GRID_CLASS = cn(
  "grid gap-2.5 grid-cols-[repeat(auto-fill,minmax(8.25rem,1fr))]",
  "md:max-lg:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]",
  "xl:gap-3 xl:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]",
  "2xl:grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))]",
);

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
            <div className="h-12 motion-safe:animate-pulse bg-muted xl:h-16 2xl:h-24" />
            <div className="flex flex-col gap-2 p-3">
              <div className="h-3.5 w-3/4 motion-safe:animate-pulse rounded bg-muted" />
              <div className="h-3.5 w-1/2 motion-safe:animate-pulse rounded bg-muted" />
              <div className="h-3 w-1/3 motion-safe:animate-pulse rounded bg-muted" />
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
