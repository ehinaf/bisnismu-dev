import { formatCurrency, formatPercent } from "@/lib/format";
import { decimal, roundRupiah, type Amount } from "@/lib/money";
import type { CheckoutQuote, DiscountConditions, DiscountType } from "@/lib/types";

export const WEEKDAYS = [
  { value: 1, label: "Sen", name: "Senin" },
  { value: 2, label: "Sel", name: "Selasa" },
  { value: 3, label: "Rab", name: "Rabu" },
  { value: 4, label: "Kam", name: "Kamis" },
  { value: 5, label: "Jum", name: "Jumat" },
  { value: 6, label: "Sab", name: "Sabtu" },
  { value: 0, label: "Min", name: "Minggu" },
];

/** `idle` = promo aktif tetapi di luar hari/jam berlakunya saat ini. */
export type PromoStatus = "active" | "idle" | "scheduled" | "ended" | "exhausted" | "inactive";

export const PROMO_STATUS_BADGE = {
  active: { label: "Aktif", variant: "success" },
  idle: { label: "Di luar jadwal", variant: "info" },
  scheduled: { label: "Terjadwal", variant: "info" },
  ended: { label: "Berakhir", variant: "muted" },
  exhausted: { label: "Kuota habis", variant: "warning" },
  inactive: { label: "Nonaktif", variant: "muted" },
} as const;

export const OFF_STATUSES: PromoStatus[] = ["ended", "exhausted", "inactive"];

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

export const todayInZone = (timeZone: string) => toBusinessDate(new Date().toISOString(), timeZone);

// Aritmetika tanggal kalender murni (UTC supaya tidak terpengaruh zona waktu perangkat).
export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function endOfMonth(isoDate: string): string {
  const [year, month] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** Hari (0 = Minggu) dan jam dinding usaha — sama dengan yang dipakai server. */
function businessClock(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")),
    hm: `${get("hour")}:${get("minute")}`,
  };
}

/**
 * null = sekarang masuk jadwal hari & jam promo. Selain itu keterangan kapan
 * promo jalan lagi ("Mulai jam 14.00", "Berlaku lagi Jumat").
 */
export function scheduleWait(conditions: DiscountConditions, timeZone: string): string | null {
  const { day, hm } = businessClock(timeZone);
  const days = conditions.days_of_week ?? [];
  const { hour_start: from, hour_end: to } = conditions;
  const today = days.length === 0 || days.includes(day);
  if (today) {
    if (from && hm < from) return `Mulai jam ${dotTime(from)} hari ini`;
    if (!to || hm <= to) return null;
  }
  for (let offset = 1; offset <= 7; offset++) {
    const next = (day + offset) % 7;
    if (days.length > 0 && !days.includes(next)) continue;
    const when = offset === 1 ? "besok" : WEEKDAYS.find((w) => w.value === next)?.name;
    return `Berlaku lagi ${when}${from ? ` jam ${dotTime(from)}` : ""}`;
  }
  return null;
}

const dotTime = (hm: string) => hm.replace(":", ".");

export function daysText(days: number[] | undefined): string | null {
  if (!days?.length) return null;
  if (days.length === 7) return "Setiap hari";
  const key = [...days].sort((a, b) => a - b).join(",");
  if (key === "1,2,3,4,5") return "Senin–Jumat";
  if (key === "0,6") return "Sabtu & Minggu";
  const selected = WEEKDAYS.filter((w) => days.includes(w.value));
  return selected.length <= 2
    ? selected.map((w) => w.name).join(" & ")
    : selected.map((w) => w.label).join(", ");
}

export function hoursText(from: string | undefined, to: string | undefined): string | null {
  if (from && to) return `${dotTime(from)}–${dotTime(to)}`;
  if (from) return `mulai ${dotTime(from)}`;
  if (to) return `sampai ${dotTime(to)}`;
  return null;
}

function shortDate(isoDate: string) {
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

/** Rentang tanggal kalender (YYYY-MM-DD, "" = tidak dibatasi). */
export function dateRangeLabel(from: string, to: string): string {
  if (from && to) return from === to ? shortDate(from) : `${shortDate(from)} – ${shortDate(to)}`;
  if (from) return `Mulai ${shortDate(from)}`;
  if (to) return `s/d ${shortDate(to)}`;
  return "Tanpa batas waktu";
}

export function periodLabel(start: string | null, end: string | null, timeZone: string): string {
  return dateRangeLabel(toBusinessDate(start, timeZone), toBusinessDate(end, timeZone));
}

/** Peringatan bila periode promo habis dalam 7 hari. */
export function endingSoon(end: string | null, timeZone: string): string | null {
  const last = toBusinessDate(end, timeZone);
  if (!last) return null;
  const left = Math.round((Date.parse(last) - Date.parse(todayInZone(timeZone))) / 86_400_000);
  if (left < 0 || left > 7) return null;
  if (left === 0) return "Berakhir hari ini";
  return left === 1 ? "Berakhir besok" : `Berakhir ${left} hari lagi`;
}

export function discountLabel(type: DiscountType, value: Amount): string {
  return type === "percentage" ? formatPercent(value) : formatCurrency(value);
}

/** Potongan untuk belanja `base` — aturan sama dengan mesin penjualan (dibulatkan, tak melebihi belanja). */
export function discountAmount(type: DiscountType, value: Amount, base: number, maxDiscount?: number): number {
  let amount = type === "percentage" ? decimal(base).times(value).dividedBy(100) : decimal(value);
  if (type === "percentage" && maxDiscount && maxDiscount > 0 && amount.greaterThan(maxDiscount)) {
    amount = decimal(maxDiscount);
  }
  return Math.min(roundRupiah(amount), base);
}

export function voucherShareText(
  voucher: {
    code: string;
    discount_type: DiscountType;
    value: string;
    min_purchase: string;
    max_discount: string | null;
    end_date: string | null;
  },
  businessName: string,
  timeZone: string,
): string {
  const until = toBusinessDate(voucher.end_date, timeZone);
  return [
    `Diskon ${discountLabel(voucher.discount_type, voucher.value)}${businessName ? ` di ${businessName}` : ""}!`,
    `Sebutkan kode *${voucher.code}* di kasir.`,
    Number(voucher.min_purchase) > 0 ? `Minimal belanja ${formatCurrency(voucher.min_purchase)}.` : null,
    voucher.max_discount ? `Potongan maksimal ${formatCurrency(voucher.max_discount)}.` : null,
    until ? `Berlaku sampai ${shortDate(until)}.` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

// Tanpa 0/O dan 1/I supaya kode gampang disebut dan diketik.
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function randomVoucherCode(length = 6): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (n) => CODE_CHARS[n % CODE_CHARS.length]).join("");
}

export type VoucherState =
  | { kind: "none" }
  | { kind: "waiting" }
  | { kind: "checking" }
  | { kind: "pending" }
  | { kind: "applied"; amount: string }
  | { kind: "rejected"; message: string };

/** Penolakan server yang bisa diselesaikan kasir dengan memilih pelanggan. */
export const needsCustomer = (message: string) => message.includes("pilih pelanggan dulu");

/** Keadaan kode voucher terpasang terhadap hitungan server (quote) saat ini. */
export function voucherState(input: {
  code: string | null;
  hasItems: boolean;
  quote: CheckoutQuote | null;
  loading: boolean;
  error: string | null;
}): VoucherState {
  if (!input.code) return { kind: "none" };
  if (!input.hasItems) return { kind: "waiting" };
  if (input.loading) return { kind: "checking" };
  if (input.error && /voucher/i.test(input.error)) return { kind: "rejected", message: input.error };
  if (input.quote?.voucher) return { kind: "applied", amount: input.quote.voucher.amount };
  return { kind: "pending" };
}
