import type { BadgeProps } from "@/components/ui/badge";
import type { InventoryRow, StockMovementType } from "@/lib/types";

// Jumlah stok (NUMERIC 14,3) untuk tampilan: "1.250,5" — bukan uang.
const quantityFormat = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });

export function formatQuantity(value: string | number): string {
  return quantityFormat.format(typeof value === "string" ? Number(value) : value);
}

export type StockStatus = "out" | "low" | "ok";

/** Sama dengan GET /inventory/low-stock: stok ≤ batas minimum dianggap menipis. */
export function stockStatus(row: Pick<InventoryRow, "quantity_on_hand" | "reorder_level">): StockStatus {
  const qty = Number(row.quantity_on_hand);
  if (qty <= 0) return "out";
  if (qty <= Number(row.reorder_level)) return "low";
  return "ok";
}

export const STOCK_STATUS: Record<StockStatus, { label: string; variant: BadgeProps["variant"] }> = {
  out: { label: "Habis", variant: "danger" },
  low: { label: "Menipis", variant: "warning" },
  ok: { label: "Aman", variant: "success" },
};

export const MOVEMENT_LABELS: Record<StockMovementType, string> = {
  purchase_in: "Pembelian",
  sale_out: "Terjual",
  recipe_out: "Dipakai resep",
  adjustment: "Penyesuaian",
  return_in: "Kembali (batal/refund)",
  return_out: "Retur ke pemasok",
  transfer_in: "Transfer masuk",
  transfer_out: "Transfer keluar",
  waste: "Rusak/terbuang",
  production_in: "Produksi",
};

/**
 * Angka stok dari input pengguna, format Indonesia: titik = ribuan ("1.000" = 1000,
 * "1.250,5" = 1250.5), koma = desimal ("2,5"). Titik diikuti 1–2 angka ("2.5")
 * atau diawali nol ("0.250") tetap dibaca desimal. NaN bila tidak valid.
 */
export function parseQuantity(text: string): number {
  const value = text.trim();
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d{1,3})?$/.test(value)) return Number(value.replace(/\./g, "").replace(",", "."));
  if (/^\d+(,\d{1,3})?$/.test(value)) return Number(value.replace(",", "."));
  if (/^(\d+\.\d{1,2}|0\.\d{3})$/.test(value)) return Number(value);
  return Number.NaN;
}

/**
 * Jumlah timbangan/takaran di kasir: titik atau koma sama-sama desimal ("1.250" = 1,25),
 * mengikuti layar timbangan. Ribuan hanya dikenali bila ada koma ("1.250,5").
 */
export function parseWeighedQuantity(text: string): number {
  const value = text.trim();
  return /^\d+\.\d{1,3}$/.test(value) ? Number(value) : parseQuantity(value);
}

/** Angka tersimpan → isi awal input (koma desimal, tanpa titik ribuan) agar dibaca balik sama oleh parseQuantity. */
export function quantityToInput(value: string | number): string {
  return String(Number(value)).replace(".", ",");
}
