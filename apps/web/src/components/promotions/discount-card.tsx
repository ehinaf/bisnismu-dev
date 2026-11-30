import type { PromoCardData, PromoFact } from "@/components/promotions/promo-card";
import { formatCurrency } from "@/lib/format";
import {
  daysText,
  discountLabel,
  endingSoon,
  hoursText,
  periodLabel,
  promoStatus,
  scheduleWait,
} from "@/lib/promotions";
import type { Discount, DiscountConditions, DiscountScope } from "@/lib/types";

/** Daftar kategori & produk untuk menerjemahkan id sasaran promo jadi nama. */
export interface DiscountTargets {
  categories: Array<{ id: string; name: string }>;
  items: Array<{ id: string; name: string }>;
}

function names(ids: string[] | undefined, source: Array<{ id: string; name: string }>) {
  const found = (ids ?? []).map((id) => source.find((x) => x.id === id)?.name).filter(Boolean);
  if (found.length === 0) return null;
  return found.length > 2 ? `${found.slice(0, 2).join(", ")} +${found.length - 2} lagi` : found.join(", ");
}

function targetText(scope: DiscountScope, c: DiscountConditions, targets: DiscountTargets): string {
  if (scope === "category") {
    const found = names(c.category_ids, targets.categories);
    return found ? `Kategori ${found}` : "Kategori belum dipilih";
  }
  if (scope === "specific_items") return names(c.item_ids, targets.items) ?? "Produk belum dipilih";
  if (scope === "min_purchase") {
    return c.min_amount ? `Belanja min. ${formatCurrency(c.min_amount)}` : "Belanja minimal";
  }
  return "Semua produk";
}

export function describeDiscount(
  d: { scope: DiscountScope; conditions: DiscountConditions; period: string },
  targets: DiscountTargets,
): PromoFact[] {
  const c = d.conditions;
  const schedule = [daysText(c.days_of_week), hoursText(c.hour_start, c.hour_end)].filter(Boolean).join(" · ");
  return [
    { icon: d.scope === "min_purchase" ? "min" : "target", text: targetText(d.scope, c, targets) },
    ...(schedule ? [{ icon: "schedule", text: schedule } as const] : []),
    { icon: "period", text: d.period },
  ];
}

export function discountCard(d: Discount, targets: DiscountTargets, timeZone: string): PromoCardData {
  const conditions = d.conditions ?? {};
  const base = promoStatus(d);
  const wait = base === "active" ? scheduleWait(conditions, timeZone) : null;
  const status = wait ? "idle" : base;

  // Semua sasaran sudah dihapus → promo "aktif" tapi tidak akan pernah memotong.
  const orphaned =
    (d.scope === "category" && !names(conditions.category_ids, targets.categories)) ||
    (d.scope === "specific_items" && !names(conditions.item_ids, targets.items));
  const ending = base === "active" ? endingSoon(d.end_date, timeZone) : null;

  return {
    title: d.name,
    value: discountLabel(d.discount_type, d.value),
    facts: describeDiscount(
      { scope: d.scope, conditions, period: periodLabel(d.start_date, d.end_date, timeZone) },
      targets,
    ),
    status,
    statusLabel: status === "active" ? "Berlaku sekarang" : undefined,
    note:
      orphaned && d.is_active
        ? { text: "Sasaran sudah dihapus — ubah promo ini", tone: "warning" }
        : ending
          ? { text: ending, tone: "warning" }
          : wait
            ? { text: wait, tone: "info" }
            : null,
  };
}
