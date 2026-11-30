import type { PromoCardData } from "@/components/promotions/promo-card";
import { formatCurrency } from "@/lib/format";
import { discountLabel, endingSoon, periodLabel, promoStatus } from "@/lib/promotions";
import type { Voucher } from "@/lib/types";

/** Isi kartu voucher — dari data tersimpan maupun dari isian form. */
export function describeVoucher(v: {
  discount_type: Voucher["discount_type"];
  min_purchase: number;
  max_discount: number;
  per_customer_limit: number;
  period: string;
}): Pick<PromoCardData, "facts" | "valueNote"> {
  return {
    valueNote:
      v.discount_type === "percentage" && v.max_discount > 0 ? `maks. ${formatCurrency(v.max_discount)}` : null,
    facts: [
      {
        icon: "min",
        text: v.min_purchase > 0 ? `Min. belanja ${formatCurrency(v.min_purchase)}` : "Tanpa minimal belanja",
      },
      {
        icon: "limit",
        text: v.per_customer_limit > 0 ? `${v.per_customer_limit}× per pelanggan` : "Bebas diulang per pelanggan",
      },
      { icon: "period", text: v.period },
    ],
  };
}

export function voucherCard(v: Voucher, timeZone: string): PromoCardData {
  const status = promoStatus(v);
  const ending = status === "active" ? endingSoon(v.end_date, timeZone) : null;
  const left = v.usage_limit === null ? null : v.usage_limit - v.usage_count;
  // Kuota tinggal ≤10%.
  const running = status === "active" && left !== null && left * 10 <= (v.usage_limit ?? 0);
  return {
    ...describeVoucher({
      discount_type: v.discount_type,
      min_purchase: Number(v.min_purchase),
      max_discount: Number(v.max_discount ?? 0),
      per_customer_limit: v.per_customer_limit,
      period: periodLabel(v.start_date, v.end_date, timeZone),
    }),
    title: v.code,
    isCode: true,
    value: discountLabel(v.discount_type, v.value),
    status,
    note: ending
      ? { text: ending, tone: "warning" }
      : running
        ? { text: `Sisa ${left} kuota`, tone: "warning" }
        : null,
    usage: { used: v.usage_count, limit: v.usage_limit },
  };
}
