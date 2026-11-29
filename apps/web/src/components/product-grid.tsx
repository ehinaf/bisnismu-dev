import { PackageOpen } from "lucide-react";
import { ProductCard } from "@/components/product-card";
import { tileStock, type stockTotals } from "@/lib/pos-stock";
import type { CatalogItem } from "@/lib/types";
import { cn } from "@/lib/utils";

// Jumlah kolom mengikuti lebar area produk (auto-fill), tapi lebar minimum kartu
// naik di layar lebar supaya kartu tetap besar & lega. Dengan sidebar rail:
// 1024px → 3 kolom, 1280px → 3, 1440px → 4, 1920px → 5 (sidebar lebar: lebih sedikit).
const GRID_CLASS = cn(
  "grid gap-2.5 grid-cols-[repeat(auto-fill,minmax(8.25rem,1fr))]",
  "md:max-lg:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]",
  "lg:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]",
  "xl:gap-3 xl:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]",
  "2xl:grid-cols-[repeat(auto-fill,minmax(14.5rem,1fr))]",
);

export function ProductGrid({
  items,
  onAdd,
  loading = false,
  stock = null,
  cartQuantities,
  categoryNames,
}: {
  items: CatalogItem[];
  onAdd: (item: CatalogItem) => void;
  loading?: boolean;
  /** null = stok belum dimuat/gagal → tile tanpa info stok (server tetap memeriksa). */
  stock?: ReturnType<typeof stockTotals> | null;
  /** Jumlah per item_id yang sudah di keranjang. */
  cartQuantities?: Map<string, number>;
  /** Nama kategori per category_id — label kecil di pojok gambar kartu. */
  categoryNames?: Map<string, string>;
}) {
  if (loading) {
    return (
      <div className={GRID_CLASS} aria-busy="true">
        {Array.from({ length: 10 }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-1.5 shadow-sm xl:p-2"
          >
            <div className="h-16 motion-safe:animate-pulse rounded-xl bg-muted xl:h-20 2xl:h-28" />
            <div className="flex flex-col gap-2 px-1 pb-1">
              <div className="h-3.5 w-3/4 motion-safe:animate-pulse rounded bg-muted" />
              <div className="h-3 w-1/3 motion-safe:animate-pulse rounded bg-muted" />
              <div className="flex items-center justify-between">
                <div className="h-4 w-1/2 motion-safe:animate-pulse rounded bg-muted" />
                <div className="h-7 w-7 motion-safe:animate-pulse rounded-full bg-muted" />
              </div>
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
        <p className="text-sm text-muted-foreground">
          Tidak ada produk yang cocok.
        </p>
      </div>
    );
  }

  return (
    <div className={GRID_CLASS}>
      {items.map((item) => {
        const inCart = cartQuantities?.get(item.id) ?? 0;
        return (
          <ProductCard
            key={item.id}
            item={item}
            onAdd={onAdd}
            inCart={inCart}
            stock={tileStock(item, stock, inCart)}
            categoryName={
              item.category_id
                ? categoryNames?.get(item.category_id)
                : undefined
            }
          />
        );
      })}
    </div>
  );
}
