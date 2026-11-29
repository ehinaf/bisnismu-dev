import { formatCurrency, formatPercent } from "@/lib/format";
import type { DiscountType } from "@/lib/types";

export const WEEKDAYS = [
  { value: 1, label: "Sen" },
  { value: 2, label: "Sel" },
  { value: 3, label: "Rab" },
  { value: 4, label: "Kam" },
  { value: 5, label: "Jum" },
  { value: 6, label: "Sab" },
  { value: 0, label: "Min" },
];

export type PromoStatus = "active" | "scheduled" | "ended" | "exhausted" | "inactive";

export const PROMO_STATUS_BADGE = {
  active: { label: "Aktif", variant: "success" },
  scheduled: { label: "Terjadwal", variant: "info" },
  ended: { label: "Berakhir", variant: "muted" },
  exhausted: { label: "Kuota habis", variant: "warning" },
  inactive: { label: "Nonaktif", variant: "muted" },
} as const;

export function promoStatus(promo: {
  is_active: boolean;
  start_date: string | null;
  end_date: string | null;
  usage_limit?: number | null;
  usage_count?: number;
}): PromoStatus {
  if (!promo.is_active) return "inactive";
  const now = Date.now();
  if (promo.end_date && Date.parse(promo.end_date) < now) return "ended";
  if (promo.usage_limit != null && (promo.usage_count ?? 0) >= promo.usage_limit) return "exhausted";
  if (promo.start_date && Date.parse(promo.start_date) > now) return "scheduled";
  return "active";
}

/** Instan dari server → tanggal kalender usaha (YYYY-MM-DD) untuk input tanggal. */
export function toBusinessDate(instant: string | null, timeZone: string): string {
  if (!instant) return "";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function shortDate(isoDate: string) {
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

export function periodLabel(start: string | null, end: string | null, timeZone: string): string {
  const from = toBusinessDate(start, timeZone);
  const to = toBusinessDate(end, timeZone);
  if (from && to) return from === to ? shortDate(from) : `${shortDate(from)} – ${shortDate(to)}`;
  if (from) return `Mulai ${shortDate(from)}`;
  if (to) return `s/d ${shortDate(to)}`;
  return "Tanpa batas waktu";
}

export function discountLabel(type: DiscountType, value: string): string {
  return type === "percentage" ? formatPercent(value) : formatCurrency(value);
}
