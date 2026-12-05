import { decimal } from "@/lib/money";
import type { ItemType, PricingType } from "@/lib/types";

export const ITEM_TYPE_LABEL: Record<ItemType, string> = {
  product: "Barang",
  service: "Jasa",
  bundle: "Paket/Bundle",
  ingredient: "Bahan Baku",
};

/**
 * Kasir & form pesanan: bahan baku tidak dijual, dan kategori yang isinya hanya bahan
 * baku tidak ditampilkan (kategori kosong tetap tampil seperti biasa).
 */
export function sellableCatalog<I extends { item_type: ItemType; category_id: string | null }, C extends { id: string }>(
  items: I[],
  categories: C[],
): { items: I[]; categories: C[] } {
  const sellable = items.filter((i) => i.item_type !== "ingredient");
  const used = new Set(sellable.map((i) => i.category_id));
  const ingredientOnly = new Set(items.filter((i) => i.item_type === "ingredient" && !used.has(i.category_id)).map((i) => i.category_id));
  return { items: sellable, categories: categories.filter((c) => !ingredientOnly.has(c.id)) };
}

export const PRICING_TYPE_LABEL: Record<PricingType, string> = {
  fixed: "Harga Tetap",
  per_unit: "Per Unit",
  per_duration: "Per Durasi",
  tiered: "Tier Grosir",
  open: "Harga Bebas (input manual saat jual)",
};

/** Untung per unit & margin dari harga jual; null bila HPP/harga belum diisi. */
export function marginOf(price: number | string, cost: number | string): { profit: number; percent: number } | null {
  const p = decimal(price || 0);
  const c = decimal(cost || 0);
  if (p.lessThanOrEqualTo(0) || c.lessThanOrEqualTo(0)) return null;
  const profit = p.minus(c);
  return { profit: profit.toNumber(), percent: profit.dividedBy(p).times(100).toDecimalPlaces(1).toNumber() };
}
