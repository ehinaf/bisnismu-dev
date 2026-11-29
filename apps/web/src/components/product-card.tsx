import { formatCurrency } from "@/lib/format";
import { categoryColor } from "@/lib/category-colors";
import type { TileStock } from "@/lib/pos-stock";
import { formatQuantity } from "@/lib/stock";
import type { CatalogItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const STOCK_TEXT = {
  ok: "text-muted-foreground",
  low: "text-warning",
  out: "text-destructive",
} as const;

// Tile produk ala Square: nama, harga, sisa stok, dan jumlah yang sudah di
// keranjang. Garis kiri = warna kategori; status stok selalu berupa teks,
// bukan warna saja. Produk habis tidak bisa diketuk (server juga menolaknya).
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
  const accent = categoryColor(item.category_id);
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
      className={cn(
        "relative flex min-h-[6.25rem] touch-manipulation flex-col overflow-hidden rounded-lg border bg-card text-left transition-colors duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        inCart > 0 ? "border-primary/60" : "border-border",
        soldOut ? "cursor-not-allowed bg-muted/40" : "hover:border-primary/60 active:bg-muted",
      )}
    >
      {accent && (
        <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", soldOut && "opacity-40")} style={{ backgroundColor: accent }} />
      )}
      {item.image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.image_url} alt="" className={cn("aspect-[4/3] w-full border-b border-border object-cover", soldOut && "opacity-50")} />
      )}
      <span className="flex flex-1 flex-col gap-2 py-2.5 pl-3.5 pr-2.5">
        <span className="flex items-start gap-2">
          <span className={cn("line-clamp-2 flex-1 text-sm font-medium leading-snug", soldOut && "text-muted-foreground")}>
            {item.name}
          </span>
          {inCart > 0 && (
            <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
              {formatQuantity(inCart)}
              <span className="sr-only"> di keranjang</span>
            </span>
          )}
        </span>
        <span className="mt-auto flex flex-col gap-0.5">
          <span className={cn("text-sm font-semibold", (openPrice || soldOut) && "font-medium text-muted-foreground")}>
            {openPrice ? "Harga bebas" : formatCurrency(item.base_price)}
          </span>
          {(stockLabel || hasOptions) && (
            <span className="flex items-center gap-1.5 text-xs">
              {stockLabel && <span className={cn("font-medium", STOCK_TEXT[stock!.status])}>{stockLabel}</span>}
              {stockLabel && hasOptions && <span aria-hidden className="text-muted-foreground/60">·</span>}
              {hasOptions && <span className="text-muted-foreground">Pilihan</span>}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}
