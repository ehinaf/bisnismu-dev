import { Fragment, type CSSProperties } from "react";
import { Check, Plus } from "lucide-react";
import { assetUrl } from "@/lib/api-client";
import { categoryHue, productInitials } from "@/lib/category-colors";
import { formatCurrency } from "@/lib/format";
import type { TileStock } from "@/lib/pos-stock";
import { formatQuantity } from "@/lib/stock";
import type { CatalogItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const STOCK_TEXT = {
  ok: "text-muted-foreground",
  low: "text-warning",
  out: "text-destructive",
} as const;

type ProductCardProps = {
  item: CatalogItem;
  onAdd: (item: CatalogItem) => void;
  stock?: TileStock | null;
  inCart?: number;
  categoryName?: string;
};

// Status turunan yang sama untuk kartu (kotak) dan baris (daftar).
function productState(item: CatalogItem, stock: TileStock | null | undefined, inCart: number) {
  return {
    hue: categoryHue(item.category_id),
    hasOptions: item.variant_count > 0 || item.modifier_group_count > 0,
    openPrice: item.pricing_type === "open",
    soldOut: stock?.status === "out",
    selected: inCart > 0,
    stockLabel: !stock
      ? null
      : stock.status === "out"
        ? "Habis"
        : `${stock.status === "low" ? "Sisa" : "Stok"} ${formatQuantity(stock.remaining)}`,
  };
}

// Kartu produk ala katalog modern: area gambar membulat di dalam kartu (foto,
// atau warna kategori + inisial supaya dikenali tanpa membaca) dengan label
// kategori; lalu nama, info stok/pilihan, dan baris harga + tombol "+" bulat.
// Seluruh kartu adalah satu tombol — "+" hanya penanda visual.
// Status stok selalu teks, bukan warna saja. Produk habis tidak bisa diketuk.
export function ProductCard({
  item,
  onAdd,
  stock,
  inCart = 0,
  categoryName,
}: ProductCardProps) {
  const { hue, hasOptions, openPrice, soldOut, selected, stockLabel } = productState(item, stock, inCart);

  return (
    <button
      type="button"
      disabled={soldOut && !selected}
      aria-disabled={soldOut}
      onClick={() => !soldOut && onAdd(item)}
      style={hue ? ({ "--cat": hue } as CSSProperties) : undefined}
      className={cn(
        "group flex touch-manipulation flex-col gap-2 rounded-2xl border bg-card p-1.5 text-left shadow-sm xl:gap-2.5 xl:p-2",
        "transition-[border-color,box-shadow,transform] duration-150 motion-safe:active:scale-[0.97]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        selected ? "border-primary ring-1 ring-primary" : "border-border",
        soldOut ? "cursor-not-allowed" : "hover:border-primary/60",
      )}
    >
      {/* Area gambar */}
      <span
        className={cn(
          "relative flex h-16 w-full shrink-0 items-center justify-center overflow-hidden rounded-xl xl:h-20 2xl:h-28",
          hue
            ? "bg-[hsl(var(--cat)_55%/0.14)] text-[hsl(var(--cat)_30%)] dark:bg-[hsl(var(--cat)_55%/0.2)] dark:text-[hsl(var(--cat)_78%)]"
            : "bg-muted text-muted-foreground",
          soldOut && "grayscale opacity-60",
        )}
      >
        {item.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={assetUrl(item.image_url)!} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <span aria-hidden className="text-xl font-semibold tracking-wide xl:text-2xl 2xl:text-3xl">
            {productInitials(item.name)}
          </span>
        )}
        {categoryName && (
          <span aria-hidden className="absolute left-1.5 top-1.5 max-w-[calc(100%-3.5rem)] truncate rounded-full bg-card/90 px-2 py-0.5 text-[11px] font-medium leading-4 text-foreground shadow-sm">
            {categoryName}
          </span>
        )}
        {selected && (
          <span className="absolute right-1.5 top-1.5 flex h-5 items-center gap-0.5 rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground shadow-sm">
            <Check className="h-3 w-3" strokeWidth={3} />
            {formatQuantity(inCart)}
            <span className="sr-only"> di keranjang</span>
          </span>
        )}
      </span>

      {/* Isi */}
      <span className="flex flex-1 flex-col gap-0.5 px-1 pb-0.5">
        <span
          className={cn(
            "line-clamp-2 text-sm font-semibold leading-[1.125rem] xl:text-[15px] xl:leading-5",
            soldOut && "text-muted-foreground",
          )}
        >
          {item.name}
        </span>
        <span className="flex min-h-4 items-center gap-1.5 text-xs leading-4">
          {stockLabel && <span className={cn("font-medium", STOCK_TEXT[stock!.status])}>{stockLabel}</span>}
          {stockLabel && hasOptions && <span aria-hidden className="text-muted-foreground/60">·</span>}
          {hasOptions && <span className="text-muted-foreground">Pilihan</span>}
        </span>

        {/* Harga + tombol "+" menempel di dasar supaya sejajar antar-kartu. */}
        <span className="mt-auto flex items-center justify-between gap-2 pt-1.5">
          <span
            className={cn(
              "min-w-0 truncate text-[15px] font-bold leading-5 text-primary xl:text-base",
              (openPrice || soldOut) && "text-sm font-medium text-muted-foreground xl:text-sm",
            )}
          >
            {openPrice ? "Harga bebas" : formatCurrency(item.base_price)}
          </span>
          {!soldOut && (
            <span
              aria-hidden
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors xl:h-8 xl:w-8",
                selected
                  ? "bg-primary text-primary-foreground"
                  : "bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground",
              )}
            >
              {selected ? <Check className="h-4 w-4" strokeWidth={2.5} /> : <Plus className="h-4 w-4" strokeWidth={2.5} />}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

// Baris produk untuk tampilan daftar: ringkas (±60px) supaya jauh lebih banyak
// produk terlihat tanpa menggulung — cocok untuk katalog besar / kasir yang
// mencari berdasarkan nama. Kiri: gambar kecil (foto/inisial warna kategori)
// dengan jumlah di keranjang; tengah: nama + kategori/stok/pilihan; kanan:
// harga rata kanan (mudah dibandingkan) + tombol "+". Seluruh baris satu tombol.
export function ProductListRow({ item, onAdd, stock, inCart = 0, categoryName }: ProductCardProps) {
  const { hue, hasOptions, openPrice, soldOut, selected, stockLabel } = productState(item, stock, inCart);
  // Urutan menurut pentingnya: stok → pilihan → kategori. Kategori paling akhir
  // dan satu-satunya yang boleh terpotong (chip kategori di atas sudah menjelaskannya).
  const meta = [
    stockLabel ? { key: "stock", text: stockLabel, className: cn("shrink-0 font-medium", STOCK_TEXT[stock!.status]) } : null,
    hasOptions ? { key: "opt", text: "Pilihan", className: "shrink-0" } : null,
    categoryName ? { key: "cat", text: categoryName, className: "min-w-0 truncate" } : null,
  ].filter((m) => m !== null);

  return (
    <button
      type="button"
      disabled={soldOut && !selected}
      aria-disabled={soldOut}
      onClick={() => !soldOut && onAdd(item)}
      style={hue ? ({ "--cat": hue } as CSSProperties) : undefined}
      className={cn(
        "group flex min-h-[3.75rem] w-full touch-manipulation items-center gap-3 rounded-xl border bg-card py-2 pl-2 pr-2.5 text-left shadow-sm xl:min-h-16",
        "transition-[border-color,box-shadow,transform] duration-150 motion-safe:active:scale-[0.99]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        selected ? "border-primary ring-1 ring-primary" : "border-border",
        soldOut ? "cursor-not-allowed" : "hover:border-primary/60",
      )}
    >
      {/* Gambar kecil + jumlah di keranjang */}
      <span className="relative shrink-0">
        <span
          className={cn(
            "relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-lg xl:h-12 xl:w-12",
            hue
              ? "bg-[hsl(var(--cat)_55%/0.14)] text-[hsl(var(--cat)_30%)] dark:bg-[hsl(var(--cat)_55%/0.2)] dark:text-[hsl(var(--cat)_78%)]"
              : "bg-muted text-muted-foreground",
            soldOut && "grayscale opacity-60",
          )}
        >
          {item.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={assetUrl(item.image_url)!} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span aria-hidden className="text-sm font-semibold tracking-wide">
              {productInitials(item.name)}
            </span>
          )}
        </span>
        {selected && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold tabular-nums text-primary-foreground shadow-sm ring-2 ring-card">
            {formatQuantity(inCart)}
            <span className="sr-only"> di keranjang</span>
          </span>
        )}
      </span>

      {/* Nama + keterangan */}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn(
            "line-clamp-2 text-sm font-semibold leading-5 sm:line-clamp-1 xl:text-[15px]",
            soldOut && "text-muted-foreground",
          )}
        >
          {item.name}
        </span>
        {meta.length > 0 && (
          <span className="flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
            {meta.map((m, i) => (
              <Fragment key={m.key}>
                {i > 0 && (
                  <span aria-hidden className="shrink-0 text-muted-foreground/60">
                    ·
                  </span>
                )}
                <span className={m.className}>{m.text}</span>
              </Fragment>
            ))}
          </span>
        )}
      </span>

      {/* Harga + "+" */}
      <span
        className={cn(
          "shrink-0 text-right text-[15px] font-bold tabular-nums leading-5 text-primary xl:text-base",
          (openPrice || soldOut) && "text-sm font-medium text-muted-foreground xl:text-sm",
        )}
      >
        {openPrice ? "Harga bebas" : formatCurrency(item.base_price)}
      </span>
      {!soldOut && (
        <span
          aria-hidden
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors",
            selected
              ? "bg-primary text-primary-foreground"
              : "bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground",
          )}
        >
          {selected ? <Check className="h-4 w-4" strokeWidth={2.5} /> : <Plus className="h-4 w-4" strokeWidth={2.5} />}
        </span>
      )}
    </button>
  );
}
