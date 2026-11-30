import type { BadgeProps } from "@/components/ui/badge";
import { subtractMoney } from "@/lib/money";
import type { StockOpname, StockOpnameStatus, StockTransferStatus } from "@/lib/types";

export const TRANSFER_STATUS: Record<StockTransferStatus, { label: string; variant: BadgeProps["variant"] }> = {
  draft: { label: "Draf", variant: "muted" },
  sent: { label: "Dalam perjalanan", variant: "warning" },
  received: { label: "Diterima", variant: "success" },
  cancelled: { label: "Dibatalkan", variant: "danger" },
};

export const OPNAME_STATUS: Record<StockOpnameStatus, { label: string; variant: BadgeProps["variant"] }> = {
  draft: { label: "Draf", variant: "warning" },
  completed: { label: "Selesai", variant: "success" },
  cancelled: { label: "Dibatalkan", variant: "muted" },
};

export type OpnameLine = StockOpname["items"][number];

export const opnameLineName = (line: OpnameLine) => `${line.item.name}${line.variant ? ` · ${line.variant.name}` : ""}`;

/** Fisik − sistem (angka stok, bukan uang — dihitung tetap lewat Decimal). */
export const opnameDifference = (line: OpnameLine) =>
  line.difference !== null ? Number(line.difference) : subtractMoney(line.counted_qty, line.system_qty);

export const opnameDifferences = (opname: StockOpname) => opname.items.filter((l) => opnameDifference(l) !== 0);

export const opnameCounted = (opname: StockOpname) => opname.items.filter((l) => l.counted_at !== null).length;

export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
