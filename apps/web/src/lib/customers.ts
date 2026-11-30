import { toWhatsAppNumber } from "@/lib/whatsapp";

/** Pelanggan dianggap "lama tidak datang" setelah sekian hari tanpa transaksi. */
export const INACTIVE_DAYS = 30;

export const dateOf = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

/** Selisih hari kalender lokal sampai hari ini (0 = hari ini). */
export function daysSince(iso: string): number {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((startOfDay(new Date()) - startOfDay(new Date(iso))) / 86_400_000);
}

/** "Hari ini" / "Kemarin" / "12 hari lalu" / tanggal bila sudah lebih dari 2 bulan. */
export function relativeDay(iso: string): string {
  const days = daysSince(iso);
  if (days <= 0) return "Hari ini";
  if (days === 1) return "Kemarin";
  return days <= 60 ? `${days} hari lalu` : dateOf(iso);
}

/** Kunci pembanding nomor HP: "0812-…" dan "+62 812…" dianggap sama. */
export function phoneKey(phone: string | null | undefined): string {
  return toWhatsAppNumber(phone) ?? (phone ?? "").replace(/\D/g, "");
}
