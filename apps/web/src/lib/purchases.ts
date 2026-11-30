import type { BadgeProps } from "@/components/ui/badge";
import Decimal from "decimal.js";
import { decimal, roundRupiah, subtractMoney } from "@/lib/money";
import { quantityToInput } from "@/lib/stock";
import type { InventoryRow, ItemDetail, ItemVariant, PurchaseOrder, PurchaseOrderStatus } from "@/lib/types";

export const PO_STATUS: Record<PurchaseOrderStatus, { label: string; variant: BadgeProps["variant"] }> = {
  draft: { label: "Draf", variant: "muted" },
  ordered: { label: "Dipesan", variant: "warning" },
  partially_received: { label: "Diterima sebagian", variant: "info" },
  received: { label: "Diterima", variant: "success" },
  cancelled: { label: "Dibatalkan", variant: "danger" },
};

export const canCancelOrder = (o: PurchaseOrder) => o.status === "draft" || o.status === "ordered";
export const canReceiveOrder = (o: PurchaseOrder) => o.status === "ordered" || o.status === "partially_received";

type Line = PurchaseOrder["items"][number];

export const lineName = (line: Line) => `${line.item.name}${line.variant ? ` · ${line.variant.name}` : ""}`;
export const lineRemaining = (line: Line) => Math.max(0, subtractMoney(line.quantity_ordered, line.quantity_received));
export const completeLines = (o: PurchaseOrder) => o.items.filter((l) => lineRemaining(l) === 0).length;

/** Baris di formulir PO; jumlah masih teks selama bisa diubah. */
export interface DraftLine {
  item_id: string;
  variant_id?: string;
  label: string;
  quantity: string;
  unit_cost: number;
}

/** Usulan restok: sampai 2× batas minimum, paling sedikit 1. */
function restockQuantity(row: InventoryRow): number {
  const need = decimal(row.reorder_level).times(2).minus(row.quantity_on_hand);
  const rounded = need.toDecimalPlaces(row.allow_decimal ? 3 : 0, Decimal.ROUND_UP);
  return rounded.greaterThan(0) ? rounded.toNumber() : 1;
}

/** Baris stok terpilih → baris PO. HPP katalog (+ selisih varian) sebagai isian awal. */
export function restockLines(rows: InventoryRow[], items: ItemDetail[], variants: ItemVariant[]): DraftLine[] {
  return rows.flatMap((row) => {
    const item = items.find((i) => i.id === row.item_id);
    if (!item) return [];
    const variant = variants.find((v) => v.id === row.variant_id);
    const cost = decimal(item.cost_price).plus(variant?.cost_adjustment ?? 0);
    return [
      {
        item_id: row.item_id,
        variant_id: row.variant_id ?? undefined,
        label: row.variant_name ? `${row.item_name} · ${row.variant_name}` : row.item_name,
        quantity: quantityToInput(restockQuantity(row)),
        unit_cost: Math.max(0, roundRupiah(cost)),
      },
    ];
  });
}

export function shortDateTime(iso: string) {
  return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}
