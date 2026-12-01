// Baris keranjang (kasir & tambah pesanan meja). Satu item bisa muncul di
// beberapa baris bila pilihannya beda (varian, modifier, harga bebas, catatan);
// baris dengan pilihan identik digabung. Harga di sini hanya pratinjau —
// angka final selalu dari server (quote / simpan).

import type { SaleUnit } from "@/lib/types";
import { decimal } from "@/lib/money";

export interface CartItem {
  line_key: string;
  item_id: string;
  name: string;
  /** Ringkasan pilihan untuk ditampilkan, mis. "Besar · Pedas · Extra keju". */
  options_label: string | null;
  variant_id: string | null;
  modifier_ids: string[];
  /** Harga manual untuk item pricing_type='open'. */
  open_price: number | null;
  notes: string | null;
  /** Karyawan yang mengerjakan — dasar komisi. */
  served_by: string | null;
  /** Produk ini punya aturan komisi → baris menampilkan pemilih karyawan. */
  commissionable: boolean;
  unit_price: number;
  quantity: number;
  /** Satuan jual, untuk label harga & hitungan barang. */
  unit: SaleUnit | null;
}

export interface NewCartLine {
  item_id: string;
  name: string;
  unit_price: number;
  quantity?: number;
  variant_id?: string | null;
  variant_name?: string | null;
  modifier_ids?: string[];
  modifier_names?: string[];
  open_price?: number | null;
  notes?: string | null;
  served_by?: string | null;
  commissionable?: boolean;
  unit?: SaleUnit | null;
}

/** Jumlah maksimal 3 desimal (NUMERIC 14,3), dijumlah tanpa galat float (1,1 + 2,2 = 3,3). */
function sumQuantity(a: number, b = 0): number {
  return decimal(a).plus(b).toDecimalPlaces(3).toNumber();
}

/** "3 barang": barang timbangan/takaran (3,5 kg) dihitung satu barang per baris. */
export function countCartItems(lines: Array<Pick<CartItem, "quantity" | "unit">>): number {
  return lines.reduce((n, line) => n + (line.unit?.allow_decimal ? 1 : line.quantity), 0);
}

export function isCommissionable(item: { commission_type: string | null; commission_value: string }): boolean {
  return !!item.commission_type && Number(item.commission_value) > 0;
}

function lineKey(line: Pick<CartItem, "item_id" | "variant_id" | "modifier_ids" | "open_price" | "notes" | "served_by">): string {
  return [line.item_id, line.variant_id ?? "", [...line.modifier_ids].sort().join(","), line.open_price ?? "", line.notes ?? "", line.served_by ?? ""].join("|");
}

export function addCartLine(lines: CartItem[], line: NewCartLine): CartItem[] {
  const modifier_ids = line.modifier_ids ?? [];
  const notes = line.notes?.trim() || null;
  const candidate = {
    item_id: line.item_id,
    variant_id: line.variant_id ?? null,
    modifier_ids,
    open_price: line.open_price ?? null,
    notes,
    served_by: line.served_by ?? null,
  };
  const key = lineKey(candidate);
  const quantity = line.quantity ?? 1;

  if (lines.some((l) => l.line_key === key)) {
    return lines.map((l) => (l.line_key === key ? { ...l, quantity: sumQuantity(l.quantity, quantity) } : l));
  }
  const label = [line.variant_name, ...(line.modifier_names ?? []), notes].filter(Boolean).join(" · ");
  return [
    ...lines,
    { ...candidate, line_key: key, name: line.name, options_label: label || null, unit_price: line.unit_price, quantity: sumQuantity(quantity), commissionable: !!line.commissionable, unit: line.unit ?? null },
  ];
}

export function setCartLineQuantity(lines: CartItem[], key: string, quantity: number): CartItem[] {
  const next = sumQuantity(quantity);
  if (next <= 0) return lines.filter((l) => l.line_key !== key);
  return lines.map((l) => (l.line_key === key ? { ...l, quantity: next } : l));
}

/** Ganti karyawan satu baris; bila jadi identik dengan baris lain, keduanya digabung. */
export function setCartLineStaff(lines: CartItem[], key: string, servedBy: string | null): CartItem[] {
  const target = lines.find((l) => l.line_key === key);
  if (!target) return lines;
  const nextKey = lineKey({ ...target, served_by: servedBy });
  if (nextKey === key) return lines;
  const twin = lines.find((l) => l.line_key === nextKey);
  if (twin) {
    return lines
      .filter((l) => l.line_key !== key)
      .map((l) => (l.line_key === nextKey ? { ...l, quantity: sumQuantity(l.quantity, target.quantity) } : l));
  }
  return lines.map((l) => (l.line_key === key ? { ...l, served_by: servedBy, line_key: nextKey } : l));
}

/** Bentuk baris untuk API (quote, simpan, hold, tambah pesanan) — harga dihitung server. */
export function toTransactionLine(line: CartItem) {
  return {
    item_id: line.item_id,
    quantity: line.quantity,
    ...(line.variant_id ? { variant_id: line.variant_id } : {}),
    ...(line.modifier_ids.length > 0 ? { modifier_ids: line.modifier_ids } : {}),
    ...(line.open_price !== null ? { unit_price: line.open_price } : {}),
    ...(line.notes ? { notes: line.notes } : {}),
    ...(line.served_by ? { served_by: line.served_by } : {}),
  };
}
