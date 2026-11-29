// Semua hitungan uang di web lewat Decimal (CLAUDE.md aturan 1) — tidak pernah
// aritmetika float. Hasil dikembalikan sebagai number hanya di tepi (state,
// payload API, format tampilan); nilainya sudah eksak sampai desimalnya.
import Decimal from "decimal.js";

export type Amount = number | string;

export function decimal(value: Amount): Decimal {
  return new Decimal(value);
}

export function addMoney(...values: Amount[]): number {
  return values.reduce<Decimal>((sum, value) => sum.plus(value), new Decimal(0)).toNumber();
}

export function subtractMoney(from: Amount, ...values: Amount[]): number {
  return values.reduce<Decimal>((rest, value) => rest.minus(value), new Decimal(from)).toNumber();
}

export function multiplyMoney(price: Amount, quantity: Amount): number {
  return new Decimal(price).times(quantity).toNumber();
}

/** Rupiah penuh, half-up — sama dengan roundMoney di server. */
export function roundRupiah(value: Decimal | Amount): number {
  return new Decimal(value).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}
