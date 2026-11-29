import type { CSSProperties } from "react";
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

// Tile produk ala Square. Bagian atas = warna kategori + inisial (atau foto),
// supaya kasir mengenali produk dari warna & bentuk tanpa membaca. Bagian
// bawah = nama, harga, stok. Status stok selalu teks, bukan warna saja.
// Produk habis tidak bisa diketuk (server juga menolaknya).
export function ProductCard({
  item,
  onAdd,
  stock,
  inCart = 0,
}: {
  item: CatalogItem;
  onAdd: (item: CatalogItem) => void;
  stock?: TileStock | null;
  inCart?: number;
}) {
  const hue = categoryHue(item.category_id);
  const hasOptions = item.variant_count > 0 || item.modifier_group_count > 0;
  const openPrice = item.pricing_type === "open";
  const soldOut = stock?.status === "out";
  const stockLabel = !stock
    ? null
    : stock.status === "out"
      ? "Habis"
      : `${stock.status === "low" ? "Sisa" : "Stok"} ${formatQuantity(stock.remaining)}`;

  return (
    <button
      type="button"
      disabled={soldOut && inCart === 0}
      aria-disabled={soldOut}
      onClick={() => !soldOut && onAdd(item)}
      style={hue ? ({ "--cat": hue } as CSSProperties) : undefined}
      className={cn(
        "group flex touch-manipulation flex-col overflow-hidden rounded-xl border bg-card text-left",
        "transition-[border-color,box-shadow,transform] duration-150 motion-safe:active:scale-[0.97]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        inCart > 0 ? "border-primary ring-1 ring-primary" : "border-border",
        soldOut ? "cursor-not-allowed" : "hover:border-primary/60",
      )}
    >
      <span
        className={cn(
          "relative flex h-12 w-full shrink-0 items-center justify-center xl:h-16 2xl:h-24",
          hue
            ? "bg-[hsl(var(--cat)_55%/0.14)] text-[hsl(var(--cat)_30%)] dark:bg-[hsl(var(--cat)_55%/0.2)] dark:text-[hsl(var(--cat)_78%)]"
            : "bg-muted text-muted-foreground",
          soldOut && "grayscale opacity-60",
        )}
      >
        {item.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.image_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <span aria-hidden className="text-lg font-semibold tracking-wide xl:text-xl 2xl:text-2xl">
            {productInitials(item.name)}
          </span>
        )}
        {inCart > 0 && (
          <span className="absolute right-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground ring-2 ring-card">
            {formatQuantity(inCart)}
            <span className="sr-only"> di keranjang</span>
          </span>
        )}
      </span>
      <span className="flex flex-1 flex-col gap-1.5 px-2.5 py-2 xl:px-3 xl:py-2.5">
        <span className={cn("line-clamp-2 text-sm font-medium leading-[1.125rem] xl:text-[15px] xl:leading-5", soldOut && "text-muted-foreground")}>
          {item.name}
        </span>
        {/* Harga & stok menempel di dasar tile supaya sejajar antar-tile. */}
        <span className="mt-auto flex flex-col">
          <span className={cn(
              "text-[15px] font-semibold leading-5 xl:text-lg xl:leading-6",
              (openPrice || soldOut) && "text-sm font-medium text-muted-foreground xl:text-[15px]",
            )}>
            {openPrice ? "Harga bebas" : formatCurrency(item.base_price)}
          </span>
          <span className="flex min-h-4 items-center gap-1.5 text-xs leading-4 xl:text-[13px]">
            {stockLabel && <span className={cn("font-medium", STOCK_TEXT[stock!.status])}>{stockLabel}</span>}
            {stockLabel && hasOptions && <span aria-hidden className="text-muted-foreground/60">·</span>}
            {hasOptions && <span className="text-muted-foreground">Pilihan</span>}
          </span>
        </span>
      </span>
    </button>
  );
}
