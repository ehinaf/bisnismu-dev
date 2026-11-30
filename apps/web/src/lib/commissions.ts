import { formatCurrency } from "@/lib/format";
import type { CommissionBreakdown, CommissionEntry } from "@/lib/types";

export const serviceName = (e: CommissionEntry) =>
  [e.transaction_item.item_name_snapshot, e.transaction_item.variant_name_snapshot].filter(Boolean).join(" · ");

/** Alasan potongan; null = komisi biasa. */
export function deductionReason(e: CommissionEntry) {
  if (Number(e.amount) >= 0) return null;
  return e.transaction_item.transaction.status === "void" ? "Potongan · transaksi dibatalkan" : "Potongan · refund";
}

export const paidAtLabel = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export interface CommissionSlip extends CommissionBreakdown {
  name: string;
  paid_at: string;
}

/** Teks slip untuk disalin atau dikirim lewat WhatsApp. */
export function slipText(slip: CommissionSlip, outletName: string | null) {
  return [
    `*Slip komisi${outletName ? ` — ${outletName}` : ""}*`,
    `Nama: ${slip.name}`,
    `Dibayar: ${paidAtLabel(slip.paid_at)}`,
    "",
    `Komisi (${slip.jobs} pekerjaan): ${formatCurrency(slip.gross)}`,
    ...(Number(slip.deductions) > 0 ? [`Potongan: -${formatCurrency(slip.deductions)}`] : []),
    `*Total diterima: ${formatCurrency(slip.amount)}*`,
  ].join("\n");
}
