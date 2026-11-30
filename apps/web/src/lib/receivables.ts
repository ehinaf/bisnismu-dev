import type { BadgeProps } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/format";
import { subtractMoney } from "@/lib/money";
import type { CustomerReceivable, ReceivableStatus } from "@/lib/types";

export const RECEIVABLE_STATUS: Record<ReceivableStatus, { label: string; variant: BadgeProps["variant"] }> = {
  outstanding: { label: "Belum dibayar", variant: "danger" },
  partially_paid: { label: "Sebagian", variant: "warning" },
  paid: { label: "Lunas", variant: "success" },
  written_off: { label: "Dihapus", variant: "muted" },
};

export const PAYMENT_METHODS = [
  { value: "cash", label: "Tunai" },
  { value: "transfer", label: "Transfer" },
  { value: "qris", label: "QRIS" },
];

export const methodLabel = (value: string) => PAYMENT_METHODS.find((m) => m.value === value)?.label ?? value;

export const isOpenReceivable = (r: CustomerReceivable) => r.status === "outstanding" || r.status === "partially_paid";

export const remainingOf = (r: CustomerReceivable) => subtractMoney(r.amount, r.amount_paid);

/** Pesan pengingat kasbon untuk WhatsApp. */
export const receivableReminder = (name: string | null, outstanding: number | string) =>
  `Halo ${name ?? ""}, kami ingatkan sisa kasbon Anda sebesar ${formatCurrency(outstanding)}. Terima kasih.`;
