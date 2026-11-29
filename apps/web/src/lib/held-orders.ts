import { addMoney } from "@/lib/money";
import { formatQuantity } from "@/lib/stock";
import type { OpenBillTransaction, TransactionItemDetail } from "@/lib/types";

/**
 * Seberapa lama order sudah menunggu — dipakai untuk warna penanda di kartu
 * Hold Order. Selalu disertai teks lamanya (warna bukan satu-satunya penanda).
 */
export type HoldAge = "fresh" | "long" | "stale";

export const HOLD_LONG_MINUTES = 30;
export const HOLD_STALE_MINUTES = 120;

export function holdMinutes(createdAt: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - Date.parse(createdAt)) / 60000));
}

export function holdAge(createdAt: string, now = Date.now()): HoldAge {
  const minutes = holdMinutes(createdAt, now);
  if (minutes >= HOLD_STALE_MINUTES) return "stale";
  if (minutes >= HOLD_LONG_MINUTES) return "long";
  return "fresh";
}

/** Jumlah barang (menjumlah kuantitas, mis. "3,5" untuk laundry kiloan). */
export function billItemCount(bill: OpenBillTransaction): string {
  return formatQuantity(addMoney(...bill.items.map((i) => i.quantity)));
}

/** "Large · Pedas, Telur" — varian lalu modifier, seperti di keranjang kasir. */
export function itemOptionsLabel(item: TransactionItemDetail): string {
  return [item.variant_name_snapshot, (item.modifiers ?? []).map((m) => m.modifier_name_snapshot).join(", ")]
    .filter(Boolean)
    .join(" · ");
}

/** Jam "10.42"; tambah tanggal bila bukan hari ini ("29 Nov, 21.10"). */
export function holdTimeLabel(createdAt: string, now = Date.now()): string {
  const date = new Date(createdAt);
  const time = date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  const sameDay = new Date(now).toDateString() === date.toDateString();
  if (sameDay) return time;
  return `${date.toLocaleDateString("id-ID", { day: "numeric", month: "short" })}, ${time}`;
}

/**
 * Nomor pendek untuk kartu & judul: "INV-DC4464-20261130-0012" → "#0012"
 * (nomor urut harian). Nomor lengkap tetap tampil di Info order & struk.
 */
export function shortOrderNumber(transactionNumber: string): string {
  const seq = transactionNumber.split("-").at(-1);
  return seq && seq !== transactionNumber ? `#${seq}` : transactionNumber;
}

/** Inisial avatar pelanggan: "Budi Santoso" → "BS". */
export function nameInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Cocokkan pencarian di halaman Hold Order: nomor, pelanggan, HP, catatan, item. */
export function billMatches(bill: OpenBillTransaction, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    bill.transaction_number,
    bill.customer?.name,
    bill.customer?.phone,
    bill.notes,
    bill.cashier?.name,
    ...bill.items.map((i) => i.item_name_snapshot),
  ];
  return haystack.some((v) => v?.toLowerCase().includes(q));
}
