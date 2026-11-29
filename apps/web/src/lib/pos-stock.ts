import { decimal } from "@/lib/money";
import type { CatalogItem, InventoryRow } from "@/lib/types";

export type TileStockStatus = "ok" | "low" | "out";

export interface TileStock {
  /** Sisa setelah dikurangi isi keranjang. */
  remaining: number;
  status: TileStockStatus;
}

interface Totals {
  onHand: number;
  reorder: number;
}

/** Stok per produk di outlet aktif; item bervarian dijumlah dari semua variannya. */
export function stockTotals(rows: InventoryRow[]): Map<string, Totals> {
  const totals = new Map<string, { onHand: ReturnType<typeof decimal>; reorder: ReturnType<typeof decimal> }>();
  for (const row of rows) {
    const current = totals.get(row.item_id) ?? { onHand: decimal(0), reorder: decimal(0) };
    totals.set(row.item_id, {
      onHand: current.onHand.plus(row.quantity_on_hand),
      reorder: current.reorder.plus(row.reorder_level),
    });
  }
  return new Map([...totals].map(([id, t]) => [id, { onHand: t.onHand.toNumber(), reorder: t.reorder.toNumber() }]));
}

/**
 * Hanya barang yang stoknya sendiri berkurang saat dijual. Resep, paket, dan
 * jasa memotong stok lain (atau tidak sama sekali), jadi tile-nya tanpa angka stok.
 */
export function tileStock(item: CatalogItem, totals: Map<string, Totals> | null, inCart: number): TileStock | null {
  if (!totals || !item.track_stock || item.use_recipe || item.item_type === "bundle") return null;
  const entry = totals.get(item.id) ?? { onHand: 0, reorder: 0 };
  const remaining = Math.max(0, decimal(entry.onHand).minus(inCart).toNumber());
  const status: TileStockStatus = remaining <= 0 ? "out" : remaining <= entry.reorder ? "low" : "ok";
  return { remaining, status };
}
