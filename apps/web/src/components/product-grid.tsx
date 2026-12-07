"use client";

import { PackageOpen } from "lucide-react";
import { ProductCard, ProductListRow } from "@/components/product-card";
import { useProductView, type ProductView } from "@/lib/hooks/use-product-view";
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

// Tampilan daftar: satu kolom di ponsel & tablet (harga rata kanan mudah
// dibandingkan); dua kolom atau lebih hanya bila area produk ≥ ±46rem (desktop).
const LIST_CLASS = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-2 xl:gap-2.5";

export function ProductGrid({
  items,
  onAdd,
  loading = false,
  stock = null,
  cartQuantities,
  categoryNames,
  emptyHint,
  onResetFilters,
  view: viewProp,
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
  /** Kalimat penjelas saat kosong, mis. kata kunci yang dicari. */
  emptyHint?: string;
  /** Diisi bila ada filter aktif → tombol "Tampilkan semua produk". */
  onResetFilters?: () => void;
  /** Paksa tampilan tertentu; default mengikuti pilihan perangkat (ProductViewToggle). */
  view?: ProductView;
}) {
  const [storedView] = useProductView();
  const view = viewProp ?? storedView;

  if (loading && view === "list") {
    return (
      <div className={LIST_CLASS} aria-busy="true">
        {Array.from({ length: 10 }).map((_, i) => (
          <div
            key={i}
            className="flex min-h-[3.75rem] items-center gap-3 rounded-xl border border-border bg-card py-2 pl-2 pr-2.5 shadow-sm xl:min-h-16"
          >
            <div className="h-11 w-11 shrink-0 motion-safe:animate-pulse rounded-lg bg-muted xl:h-12 xl:w-12" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="h-3.5 w-2/3 motion-safe:animate-pulse rounded bg-muted" />
              <div className="h-3 w-1/3 motion-safe:animate-pulse rounded bg-muted" />
            </div>
            <div className="h-4 w-16 shrink-0 motion-safe:animate-pulse rounded bg-muted" />
            <div className="h-8 w-8 shrink-0 motion-safe:animate-pulse rounded-full bg-muted" />
          </div>
        ))}
      </div>
    );
  }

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
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card/60 px-6 py-16 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
          <PackageOpen className="h-6 w-6 text-primary" />
        </span>
        <div>
          <p className="text-sm font-semibold">Produk tidak ditemukan</p>
          <p className="mt-1 text-sm text-muted-foreground">{emptyHint ?? "Belum ada produk di katalog."}</p>
        </div>
        {onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="h-9 rounded-lg border border-border bg-card px-3 text-sm font-medium transition-colors hover:bg-muted"
          >
            Tampilkan semua produk
          </button>
        )}
      </div>
    );
  }

  const Tile = view === "list" ? ProductListRow : ProductCard;
  return (
    <div className={view === "list" ? LIST_CLASS : GRID_CLASS}>
      {items.map((item) => {
        const inCart = cartQuantities?.get(item.id) ?? 0;
        return (
          <Tile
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
