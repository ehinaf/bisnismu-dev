import type { BadgeProps } from "@/components/ui/badge";
import { localIsoDate } from "@/lib/dates";
import { formatQuantity } from "@/lib/stock";
import type { PreorderStage, PreorderSummary } from "@/lib/types";

// Pesanan (pre-order): catering, kue, pesanan jauh hari dengan DP. Selesai =
// dilunasi lewat pembayaran open bill; batal = void (DP dikembalikan).

export const PREORDER_STAGES: ReadonlyArray<{ value: PreorderStage; label: string; hint: string }> = [
  { value: "pending", label: "Baru", hint: "Belum mulai dikerjakan" },
  { value: "in_progress", label: "Diproses", hint: "Sedang dimasak / disiapkan" },
  { value: "ready", label: "Siap", hint: "Siap diantar / diambil" },
];

export const STAGE_BADGE: Record<PreorderStage, BadgeProps["variant"]> = {
  pending: "muted",
  in_progress: "info",
  ready: "success",
};

export const stageLabel = (stage: PreorderStage | null) =>
  PREORDER_STAGES.find((s) => s.value === stage)?.label ?? "Baru";

export type PaymentState = "none" | "partial" | "paid";

/** Status pembayaran pesanan aktif: belum DP / sudah DP / DP sudah menutup semua. */
export function paymentState(order: Pick<PreorderSummary, "deposit_total" | "amount_due">): PaymentState {
  if (Number(order.deposit_total) <= 0) return "none";
  return Number(order.amount_due) <= 0 ? "paid" : "partial";
}

export const PAYMENT_BADGE: Record<PaymentState, { label: string; variant: BadgeProps["variant"] }> = {
  none: { label: "Belum DP", variant: "warning" },
  partial: { label: "Sudah DP", variant: "default" },
  paid: { label: "Lunas (DP)", variant: "success" },
};

/** Persentase DP terhadap total, dibulatkan ke bawah (mis. "DP 40%"). */
export function depositPercent(order: Pick<PreorderSummary, "deposit_total" | "total">): number {
  const total = Number(order.total);
  return total > 0 ? Math.floor((Number(order.deposit_total) / total) * 100) : 0;
}

/** Status pesanan yang sudah tidak aktif. */
export function closedLabel(status: string): { label: string; variant: BadgeProps["variant"] } {
  if (status === "void") return { label: "Dibatalkan", variant: "muted" };
  if (status === "refunded") return { label: "Di-refund", variant: "danger" };
  if (status === "partially_refunded") return { label: "Refund sebagian", variant: "warning" };
  return { label: "Selesai", variant: "success" };
}

export const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

/** "Hari ini", "Besok", "Kemarin", atau "Sabtu, 6 Des 2026". */
export function dayLabel(iso: string, now = new Date()): string {
  const day = localIsoDate(new Date(iso));
  const shift = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    return localIsoDate(d);
  };
  if (day === shift(0)) return "Hari ini";
  if (day === shift(1)) return "Besok";
  if (day === shift(-1)) return "Kemarin";
  return new Date(iso).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    ...(new Date(iso).getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

/** Tanggal lengkap untuk detail & invoice: "Sabtu, 6 Desember 2026 · 11.00". */
export const fullScheduleLabel = (iso: string) =>
  `${new Date(iso).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · ${timeLabel(iso)}`;

/** Lewat jam antar tapi belum diselesaikan. */
export const isOverdue = (order: Pick<PreorderSummary, "status" | "scheduled_at">, now = Date.now()) =>
  order.status === "open" && new Date(order.scheduled_at).getTime() < now;

/** Kelompokkan per tanggal antar (urutan dari server dipertahankan). */
export function groupByDay<T extends { scheduled_at: string }>(rows: T[]): Array<{ day: string; label: string; rows: T[] }> {
  const groups: Array<{ day: string; label: string; rows: T[] }> = [];
  for (const row of rows) {
    const day = localIsoDate(new Date(row.scheduled_at));
    const last = groups[groups.length - 1];
    if (last?.day === day) last.rows.push(row);
    else groups.push({ day, label: dayLabel(row.scheduled_at), rows: [row] });
  }
  return groups;
}

/** "Nasi Box Ayam ×100, Tumpeng Mini ×2 …" — ringkas untuk daftar. */
export function itemsSummary(items: PreorderSummary["items"], max = 3): string {
  const parts = items.slice(0, max).map((i) => {
    const name = i.variant_name_snapshot ? `${i.item_name_snapshot} ${i.variant_name_snapshot}` : i.item_name_snapshot;
    return `${name} ×${formatQuantity(i.quantity)}`;
  });
  const rest = items.length - max;
  return rest > 0 ? `${parts.join(", ")} +${rest} lainnya` : parts.join(", ");
}

export function preorderMatches(order: PreorderSummary, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    order.transaction_number.toLowerCase().includes(q) ||
    (order.customer?.name ?? "").toLowerCase().includes(q) ||
    (order.customer?.phone ?? "").includes(q) ||
    (order.delivery_address ?? "").toLowerCase().includes(q) ||
    order.items.some((i) => i.item_name_snapshot.toLowerCase().includes(q))
  );
}

/** Jadwal bawaan pesanan baru: besok pukul 11.00. */
export function defaultSchedule() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return { date: localIsoDate(d), time: "11:00" };
}

export function splitSchedule(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { date: localIsoDate(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}
