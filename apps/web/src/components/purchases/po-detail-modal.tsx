"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { formatCurrency } from "@/lib/format";
import { multiplyMoney } from "@/lib/money";
import { canCancelOrder, canReceiveOrder, lineName, lineRemaining, PO_STATUS, shortDateTime } from "@/lib/purchases";
import { formatQuantity } from "@/lib/stock";
import { cn } from "@/lib/utils";
import type { PurchaseOrder } from "@/lib/types";

export function PurchaseOrderDetailModal({
  order,
  busy,
  onMarkOrdered,
  onReceive,
  onCancel,
  onClose,
}: {
  order: PurchaseOrder;
  busy: boolean;
  onMarkOrdered: () => void;
  onReceive: () => void;
  onCancel: () => void;
  onClose: () => void;
}) {
  const status = PO_STATUS[order.status];
  return (
    <Modal
      open
      onClose={onClose}
      title={order.po_number}
      description={`${order.supplier?.name ?? "Tanpa supplier"} · ${order.outlet.name}`}
      className="sm:max-w-2xl"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          <Badge variant={status.variant}>{status.label}</Badge>
          <span>Dibuat {shortDateTime(order.created_at)}</span>
          {order.due_date && <span>Jatuh tempo {shortDateTime(order.due_date)}</span>}
          {order.received_at && <span>Diterima {shortDateTime(order.received_at)}</span>}
        </div>

        <ul className="divide-y divide-border rounded-xl border border-border">
          {order.items.map((line) => {
            const unit = line.item.unit?.symbol ?? "unit";
            const done = lineRemaining(line) === 0;
            return (
              <li key={line.id} className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block font-medium">{lineName(line)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatQuantity(line.quantity_ordered)} {unit} × {formatCurrency(line.unit_cost)}
                  </span>
                  <span className={cn("block text-xs", done ? "text-success" : "text-muted-foreground")}>
                    Diterima {formatQuantity(line.quantity_received)} dari {formatQuantity(line.quantity_ordered)} {unit}
                  </span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">
                  {formatCurrency(multiplyMoney(line.unit_cost, line.quantity_ordered))}
                </span>
              </li>
            );
          })}
          <li className="flex justify-between gap-3 bg-muted/30 px-3 py-2.5 text-sm">
            <span className="text-muted-foreground">Total</span>
            <span className="font-semibold tabular-nums">{formatCurrency(order.total_amount)}</span>
          </li>
        </ul>

        {(canCancelOrder(order) || canReceiveOrder(order)) && (
          <div className="flex flex-wrap justify-end gap-2">
            {canCancelOrder(order) && (
              <Button variant="outline" className="mr-auto text-destructive" disabled={busy} onClick={onCancel}>
                Batalkan PO
              </Button>
            )}
            {order.status === "draft" && (
              <Button disabled={busy} onClick={onMarkOrdered}>
                Tandai dipesan
              </Button>
            )}
            {canReceiveOrder(order) && (
              <Button disabled={busy} onClick={onReceive}>
                Catat penerimaan
              </Button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
