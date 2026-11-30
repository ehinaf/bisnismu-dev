import type { BadgeProps } from "@/components/ui/badge";
import { localIsoDate, todayIso } from "@/lib/dates";
import { addMoney, multiplyMoney } from "@/lib/money";
import type { Booking, BookingStatus } from "@/lib/types";

export const BOOKING_STATUS: Record<BookingStatus, { label: string; variant: BadgeProps["variant"] }> = {
  pending: { label: "Menunggu", variant: "warning" },
  confirmed: { label: "Terkonfirmasi", variant: "default" },
  in_progress: { label: "Dikerjakan", variant: "info" },
  completed: { label: "Selesai", variant: "success" },
  cancelled: { label: "Dibatalkan", variant: "muted" },
  no_show: { label: "Tidak hadir", variant: "muted" },
};

const PAYABLE: BookingStatus[] = ["confirmed", "in_progress", "completed"];
/** Sama dengan server (BookingService). */
const LATE_AFTER_MINUTES = 15;
const DEFAULT_DURATION_MINUTES = 60;

export const isPayable = (b: Booking) => !b.transaction_id && PAYABLE.includes(b.status);

export const isClosed = (b: Booking) => b.status === "cancelled" || b.status === "no_show";

/** Masih bisa diubah / dijadwal ulang. */
export const isEditable = (b: Booking) =>
  !b.transaction_id && (b.status === "pending" || b.status === "confirmed" || b.status === "in_progress");

/** Belum dimulai padahal jadwalnya sudah lewat. */
export const isLate = (b: Booking, now = Date.now()) =>
  !b.transaction_id &&
  (b.status === "pending" || b.status === "confirmed") &&
  new Date(b.scheduled_at).getTime() < now - LATE_AFTER_MINUTES * 60_000;

export type BookingFilter =
  | "open"
  | "late"
  | "pending"
  | "confirmed"
  | "in_progress"
  | "unpaid"
  | "completed"
  | "closed"
  | "all";

export const BOOKING_FILTERS: ReadonlyArray<{ value: BookingFilter; label: string }> = [
  { value: "open", label: "Perlu tindakan" },
  { value: "late", label: "Terlambat" },
  { value: "pending", label: "Menunggu" },
  { value: "confirmed", label: "Terkonfirmasi" },
  { value: "in_progress", label: "Dikerjakan" },
  { value: "unpaid", label: "Belum dibayar" },
  { value: "completed", label: "Selesai" },
  { value: "closed", label: "Batal / tidak hadir" },
  { value: "all", label: "Semua" },
];

export function matchesFilter(b: Booking, filter: BookingFilter) {
  if (filter === "all") return true;
  // Belum rampung: masih berjalan, atau selesai tetapi belum dibayar.
  if (filter === "open") return isPayable(b) || b.status === "pending" || b.status === "in_progress";
  if (filter === "late") return isLate(b);
  if (filter === "unpaid") return b.status === "completed" && !b.transaction_id;
  if (filter === "closed") return isClosed(b);
  return b.status === filter;
}

export const bookingServices = (b: Booking) =>
  b.items.map((line) => `${line.item.name}${line.variant ? ` · ${line.variant.name}` : ""}`).join(", ");

/** Harga katalog saat ini (belum termasuk promo/pajak) — sekadar perkiraan. */
export const bookingEstimate = (b: Booking) =>
  addMoney(
    ...b.items.map((line) =>
      multiplyMoney(addMoney(line.item.base_price, line.variant?.price_adjustment ?? 0), line.quantity),
    ),
  );

export const timeOf = (date: Date) => date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

export function durationLabel(minutes: number) {
  if (minutes >= 1440) return `${Math.round((minutes / 1440) * 10) / 10} hari`.replace(".", ",");
  if (minutes >= 60) return `${Math.floor(minutes / 60)} jam${minutes % 60 ? ` ${minutes % 60} menit` : ""}`;
  return `${minutes} menit`;
}

/** Durasi bawaan dari katalog — rumus yang sama dengan server: per baris, tidak dikali jumlah. */
export function catalogDuration(minutes: Array<number | null | undefined>) {
  return minutes.reduce<number>((sum, m) => sum + (m ?? 0), 0) || DEFAULT_DURATION_MINUTES;
}

export const bookingEnd = (start: Date, minutes: number) => new Date(start.getTime() + minutes * 60_000);

/** Jadwal staf yang beririsan dengan rentang [start, start + minutes). */
export function staffConflicts(
  bookings: Booking[],
  staffId: string,
  start: Date,
  minutes: number,
  ignoreId?: string,
) {
  const end = bookingEnd(start, minutes);
  return bookings.filter((b) => {
    if (b.id === ignoreId || b.assigned_to !== staffId || !isEditable(b)) return false;
    const otherStart = new Date(b.scheduled_at);
    return otherStart < end && bookingEnd(otherStart, b.duration_minutes) > start;
  });
}

export function dayTitle(day: string) {
  const label = new Date(`${day}T00:00:00`).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  if (day === todayIso()) return `Hari ini · ${label}`;
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return day === localIsoDate(tomorrow) ? `Besok · ${label}` : label;
}

/** Pesan konfirmasi jadwal untuk pelanggan (dikirim lewat WhatsApp). */
export function confirmationMessage(b: Booking, outletName: string) {
  const start = new Date(b.scheduled_at);
  const day = start.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" });
  return [
    `Halo ${b.customer?.name ?? "Kak"}, kami mengonfirmasi jadwal Anda di ${outletName}:`,
    "",
    `Layanan: ${bookingServices(b)}`,
    `Waktu: ${day}, pukul ${timeOf(start)}`,
    `Nomor booking: ${b.booking_number}`,
    "",
    "Mohon balas pesan ini bila jadwalnya perlu diubah. Terima kasih.",
  ].join("\n");
}
