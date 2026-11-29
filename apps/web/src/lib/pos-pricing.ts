import { addMoney, decimal, multiplyMoney, roundRupiah, subtractMoney } from "@/lib/money";
import type { RoundingMode, Tax } from "@/lib/types";

// Pratinjau instan di client selama quote server (POST /transactions/quote —
// sumber angka final, termasuk diskon otomatis & voucher) belum datang.
// Aturan pembulatan sama dengan server (sales.pricing.ts roundMoney): setiap
// komponen dibulatkan ke rupiah penuh, half-up.

/** Subtotal satu baris keranjang, dibulatkan ke rupiah (mis. harga/kg × 0,333 kg). */
export function lineSubtotal(unitPrice: number, quantity: number): number {
  return roundRupiah(decimal(unitPrice).times(quantity));
}

export function previewTaxes(subtotal: number, taxes: Tax[]): { taxTotal: number; serviceChargeTotal: number } {
  let taxTotal = 0;
  let serviceChargeTotal = 0;
  for (const t of taxes) {
    const amount = roundRupiah(decimal(subtotal).times(t.rate).dividedBy(100));
    if (t.tax_kind === "service_charge") serviceChargeTotal = addMoney(serviceChargeTotal, amount);
    else taxTotal = addMoney(taxTotal, amount);
  }
  return { taxTotal, serviceChargeTotal };
}

export function previewRounding(rawTotal: number, mode: RoundingMode): { total: number; adjustment: number } {
  const step =
    mode === "nearest_100" || mode === "up_100"
      ? 100
      : mode === "nearest_500" || mode === "up_500"
        ? 500
        : mode === "nearest_1000"
          ? 1000
          : null;

  if (!step) return { total: rawTotal, adjustment: 0 };

  const isUp = mode === "up_100" || mode === "up_500";
  const divided = decimal(rawTotal).dividedBy(step);
  const roundedSteps = isUp ? divided.ceil() : roundRupiah(divided);
  const total = multiplyMoney(step, roundedSteps.toString());
  return { total, adjustment: subtractMoney(total, rawTotal) };
}
