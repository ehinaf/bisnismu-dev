"use client";

import { StockHistory } from "@/components/stock/stock-adjust-side";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { formatQuantity } from "@/lib/stock";
import type { InventoryRow } from "@/lib/types";

const LIMIT = 50;

export function StockHistoryModal({
  row,
  outletId,
  onAdjust,
  onClose,
}: {
  row: InventoryRow;
  outletId: string;
  onAdjust: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title="Riwayat stok"
      description={[row.item_name, row.variant_name, row.sku && `SKU ${row.sku}`].filter(Boolean).join(" · ")}
      className="sm:max-w-lg"
      bodyClassName="flex flex-col overflow-hidden p-0"
    >
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
        <StockHistory key={row.id} row={row} outletId={outletId} limit={LIMIT} collapsible={false} />
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
        <p className="text-sm text-muted-foreground">
          Stok sekarang{" "}
          <span className="font-semibold tabular-nums text-foreground">
            {formatQuantity(row.quantity_on_hand)}
            {row.unit_symbol ? ` ${row.unit_symbol}` : ""}
          </span>
          <span className="block text-xs">Menampilkan hingga {LIMIT} pergerakan terbaru</span>
        </p>
        <Button type="button" onClick={onAdjust}>
          Sesuaikan stok
        </Button>
      </footer>
    </Modal>
  );
}
