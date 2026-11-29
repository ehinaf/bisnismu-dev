import type { BadgeProps } from "@/components/ui/badge";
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

export const isPayable = (b: Booking) => !b.transaction_id && PAYABLE.includes(b.status);

export const bookingServices = (b: Booking) =>
  b.items.map((line) => `${line.item.name}${line.variant ? ` · ${line.variant.name}` : ""}`).join(", ");

/** Harga katalog saat ini (belum termasuk promo/pajak) — sekadar perkiraan. */
export const bookingEstimate = (b: Booking) =>
  addMoney(
    ...b.items.map((line) =>
      multiplyMoney(addMoney(line.item.base_price, line.variant?.price_adjustment ?? 0), line.quantity),
    ),
  );
