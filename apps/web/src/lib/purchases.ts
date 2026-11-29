import type { BadgeProps } from "@/components/ui/badge";
import { subtractMoney } from "@/lib/money";
import type { PurchaseOrder, PurchaseOrderStatus } from "@/lib/types";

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
export const lineRemaining = (line: Line) =>
  Math.max(0, subtractMoney(line.quantity_ordered, line.quantity_received));
export const completeLines = (o: PurchaseOrder) => o.items.filter((l) => lineRemaining(l) === 0).length;

export function shortDateTime(iso: string) {
  return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}
