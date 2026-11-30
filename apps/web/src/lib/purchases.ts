import type { BadgeProps } from "@/components/ui/badge";
import Decimal from "decimal.js";
import { localIsoDate, todayIso } from "@/lib/dates";
import { formatCurrency } from "@/lib/format";
import { decimal, multiplyMoney, roundRupiah, subtractMoney } from "@/lib/money";
import { formatQuantity, quantityToInput } from "@/lib/stock";
import type {
  InventoryRow,
  ItemDetail,
  ItemVariant,
  PurchaseOrder,
  PurchaseLastCost,
  PurchaseOrderStatus,
  PurchasePaymentMethod,
} from "@/lib/types";

export const PO_STATUS: Record<PurchaseOrderStatus, { label: string; variant: BadgeProps["variant"] }> = {
  draft: { label: "Draf", variant: "muted" },
  ordered: { label: "Dipesan", variant: "warning" },
  partially_received: { label: "Diterima sebagian", variant: "info" },
  received: { label: "Diterima", variant: "success" },
  cancelled: { label: "Dibatalkan", variant: "danger" },
};

/** Langkah alur PO untuk penanda progres di halaman detail. */
export const PO_STEPS: Array<{ status: PurchaseOrderStatus; label: string }> = [
  { status: "draft", label: "Draf" },
  { status: "ordered", label: "Dipesan" },
  { status: "partially_received", label: "Diterima sebagian" },
  { status: "received", label: "Selesai" },
];

export const PAYMENT_METHODS: Record<PurchasePaymentMethod, string> = {
  cash: "Tunai",
  transfer: "Transfer",
  other: "Lainnya",
};

type PoLike = Pick<PurchaseOrder, "status" | "total_amount" | "amount_paid" | "due_date" | "items">;
type Line = PurchaseOrder["items"][number];

export const canEditOrder = (o: Pick<PurchaseOrder, "status">) => o.status === "draft";
export const canCancelOrder = (o: Pick<PurchaseOrder, "status">) => o.status === "draft" || o.status === "ordered";
export const canReceiveOrder = (o: Pick<PurchaseOrder, "status">) =>
  o.status === "ordered" || o.status === "partially_received";
export const canCloseOrder = (o: Pick<PurchaseOrder, "status">) => o.status === "partially_received";
const isPayable = (o: Pick<PurchaseOrder, "status">) =>
  o.status === "ordered" || o.status === "partially_received" || o.status === "received";

type NamedLine = Pick<Line, "item" | "variant">;
export const lineName = (line: NamedLine) => `${line.item.name}${line.variant ? ` · ${line.variant.name}` : ""}`;
export const lineUnit = (line: Pick<Line, "item">) => line.item.unit?.symbol ?? "unit";
type QtyLine = Pick<Line, "quantity_ordered" | "quantity_received">;
export const lineRemaining = (line: QtyLine) => Math.max(0, subtractMoney(line.quantity_ordered, line.quantity_received));
/** Yang masih bisa diretur = diterima − sudah diretur. */
export const lineReturnable = (line: Pick<Line, "quantity_received" | "quantity_returned">) =>
  Math.max(0, subtractMoney(line.quantity_received, line.quantity_returned ?? 0));
export const completeLines = (o: { items: QtyLine[] }) => o.items.filter((l) => lineRemaining(l) === 0).length;

/** Sisa tagihan ke supplier; negatif = lebih bayar (mis. harga nota turun). */
export const outstanding = (o: Pick<PurchaseOrder, "total_amount" | "amount_paid">) =>
  subtractMoney(o.total_amount, o.amount_paid);

/** Selesai tapi ada baris yang tidak lengkap = ditutup dengan sisa. */
export const closedShort = (o: Pick<PurchaseOrder, "status" | "items">) =>
  o.status === "received" && o.items.some((l) => lineRemaining(l) > 0);

const dueIso = (o: Pick<PurchaseOrder, "due_date">) => o.due_date?.slice(0, 10) ?? null;

export type PaymentState = "paid" | "partial" | "unpaid" | "overdue" | "overpaid";

export const PAYMENT_STATE: Record<PaymentState, { label: string; variant: BadgeProps["variant"] }> = {
  paid: { label: "Lunas", variant: "success" },
  partial: { label: "Dibayar sebagian", variant: "info" },
  unpaid: { label: "Belum dibayar", variant: "muted" },
  overdue: { label: "Lewat jatuh tempo", variant: "danger" },
  overpaid: { label: "Lebih bayar", variant: "warning" },
};

/** Status bayar; null untuk draf/dibatalkan (belum ada kewajiban). */
export function paymentState(o: PoLike): PaymentState | null {
  if (!isPayable(o)) return null;
  const left = outstanding(o);
  if (left < 0) return "overpaid";
  if (left === 0) return "paid";
  const due = dueIso(o);
  if (due && due < todayIso()) return "overdue";
  return Number(o.amount_paid) > 0 ? "partial" : "unpaid";
}

export const canPayOrder = (o: PoLike) => isPayable(o) && outstanding(o) > 0;

const DAY = 86_400_000;
const startOfDay = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).getTime();

/** Hari sejak dipesan untuk PO yang masih ditunggu; null bila tidak sedang ditunggu. */
export function waitingDays(o: Pick<PurchaseOrder, "status" | "ordered_at" | "created_at">): number | null {
  if (!canReceiveOrder(o)) return null;
  const since = o.ordered_at ?? o.created_at;
  return Math.max(0, Math.round((startOfDay(todayIso()) - startOfDay(localIsoDate(new Date(since)))) / DAY));
}

/** "Jatuh tempo besok" / "Lewat 3 hari" — untuk PO yang masih punya sisa tagihan. */
export function dueLabel(o: PoLike): string | null {
  const due = dueIso(o);
  if (!due || !canPayOrder(o)) return null;
  const days = Math.round((startOfDay(due) - startOfDay(todayIso())) / DAY);
  if (days < 0) return `Lewat ${-days} hari`;
  if (days === 0) return "Jatuh tempo hari ini";
  if (days === 1) return "Jatuh tempo besok";
  return `Jatuh tempo ${shortDate(due)}`;
}

/** Baris di formulir PO; jumlah masih teks selama bisa diubah. */
export interface DraftLine {
  item_id: string;
  variant_id?: string;
  label: string;
  quantity: string;
  unit_cost: number;
  /** HPP katalog (+ selisih varian) sebagai pembanding harga. */
  catalog_cost?: number;
}

export const draftKey = (line: Pick<DraftLine, "item_id" | "variant_id">) =>
  `${line.item_id}:${line.variant_id ?? ""}`;

/** Usulan restok: sampai 2× batas minimum, paling sedikit 1. */
export function restockQuantity(row: Pick<InventoryRow, "reorder_level" | "quantity_on_hand" | "allow_decimal">): number {
  const need = decimal(row.reorder_level).times(2).minus(row.quantity_on_hand);
  const rounded = need.toDecimalPlaces(row.allow_decimal ? 3 : 0, Decimal.ROUND_UP);
  return rounded.greaterThan(0) ? rounded.toNumber() : 1;
}

/** Perlu restok = stok di bawah atau sama dengan batas minimum (batas > 0). */
export const needsRestock = (row: Pick<InventoryRow, "reorder_level" | "quantity_on_hand">) =>
  Number(row.reorder_level) > 0 && Number(row.quantity_on_hand) <= Number(row.reorder_level);

export const rowLabel = (row: Pick<InventoryRow, "item_name" | "variant_name">) =>
  row.variant_name ? `${row.item_name} · ${row.variant_name}` : row.item_name;

/** Baris stok terpilih → baris PO. HPP katalog (+ selisih varian) sebagai isian awal. */
export function restockLines(rows: InventoryRow[], items: ItemDetail[], variants: ItemVariant[]): DraftLine[] {
  return rows.flatMap((row) => {
    const item = items.find((i) => i.id === row.item_id);
    if (!item) return [];
    const variant = variants.find((v) => v.id === row.variant_id);
    const cost = Math.max(0, roundRupiah(decimal(item.cost_price).plus(variant?.cost_adjustment ?? 0)));
    return [
      {
        item_id: row.item_id,
        variant_id: row.variant_id ?? undefined,
        label: rowLabel(row),
        quantity: quantityToInput(restockQuantity(row)),
        unit_cost: cost,
        catalog_cost: cost,
      },
    ];
  });
}

export interface LastCost {
  cost: number;
  po_number: string;
  supplier: string | null;
  date: string;
  /** true = dari supplier yang sama dengan PO yang sedang dibuat. */
  sameSupplier: boolean;
}

/**
 * Harga beli terakhir untuk barang ini (dari GET /procurement/last-costs) —
 * dari supplier yang sama bila ada, selain itu yang terbaru dari supplier mana pun.
 */
export function lastCost(
  rows: PurchaseLastCost[],
  key: Pick<DraftLine, "item_id" | "variant_id">,
  supplierId: string | null,
): LastCost | null {
  const matching = rows.filter((r) => r.item_id === key.item_id && (r.variant_id ?? undefined) === key.variant_id);
  const same = supplierId ? matching.find((r) => r.supplier_id === supplierId) : undefined;
  const pick = same ?? [...matching].sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!pick) return null;
  return {
    cost: Number(pick.unit_cost),
    po_number: pick.po_number,
    supplier: pick.supplier_name,
    date: pick.date,
    sameSupplier: !!same,
  };
}

/** Selisih harga terhadap pembanding dalam persen (dibulatkan), null bila tidak ada pembanding. */
export function costDiffPercent(cost: number, reference: number | undefined): number | null {
  if (!reference || reference <= 0 || cost <= 0) return null;
  return Math.round(((cost - reference) / reference) * 100);
}

export function shortDate(iso: string) {
  return new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Lama dipakai di beberapa tempat — tanggal saja. */
export const shortDateTime = shortDate;

export function dateTime(iso: string) {
  return new Date(iso).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Pesan PO untuk dikirim ke supplier lewat WhatsApp. */
export function purchaseOrderMessage(
  o: Pick<PurchaseOrder, "po_number" | "items" | "notes" | "total_amount" | "due_date"> & {
    outlet: { name: string };
    supplier: { name: string; contact_person?: string | null } | null;
  },
  business: { name: string; address?: string | null; phone?: string | null } | null,
): string {
  const greeting = o.supplier?.contact_person || o.supplier?.name;
  const lines = o.items.map(
    (line, i) =>
      `${i + 1}. ${lineName(line)} — ${formatQuantity(line.quantity_ordered)} ${lineUnit(line)} × ${formatCurrency(line.unit_cost)}`,
  );
  return [
    greeting ? `Halo ${greeting},` : "Halo,",
    "",
    `Kami ingin memesan barang berikut (${o.po_number}):`,
    ...lines,
    "",
    `Perkiraan total: ${formatCurrency(o.total_amount)}`,
    `Kirim ke: ${business?.name ? `${business.name} — ` : ""}${o.outlet.name}${business?.address ? `, ${business.address}` : ""}`,
    ...(o.due_date ? [`Jatuh tempo pembayaran: ${shortDate(o.due_date.slice(0, 10))}`] : []),
    ...(o.notes ? ["", `Catatan: ${o.notes}`] : []),
    "",
    "Mohon konfirmasi ketersediaan dan jadwal kirimnya. Terima kasih.",
  ].join("\n");
}

/** Nilai satu baris PO (jumlah dipesan × harga). */
export const lineTotal = (line: Pick<Line, "quantity_ordered" | "unit_cost">) =>
  multiplyMoney(line.unit_cost, line.quantity_ordered);
