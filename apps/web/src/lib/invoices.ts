import type { BadgeProps } from "@/components/ui/badge";
import type { InvoiceDetail, InvoiceListRow, InvoiceStatus, TransactionDetail } from "@/lib/types";

// Faktur / invoice A4: satu atau beberapa transaksi penjualan selesai dalam satu
// tagihan (mis. servis 3 unit untuk satu instansi). Status bayar mengikuti sisa
// kasbon transaksinya; pembayaran faktur melunasi kasbon dari bagian teratas.

export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; variant: BadgeProps["variant"] }> = {
  unpaid: { label: "Belum dibayar", variant: "danger" },
  partial: { label: "Dibayar sebagian", variant: "warning" },
  paid: { label: "Lunas", variant: "success" },
  cancelled: { label: "Dibatalkan", variant: "muted" },
};

/** Label status untuk badge — "Lewat tempo" menggantikan belum/sebagian bila jatuh tempo lewat. */
export function invoiceBadge(invoice: Pick<InvoiceListRow | InvoiceDetail, "status" | "is_overdue">) {
  if (invoice.is_overdue) return { label: "Lewat tempo", variant: "danger" as const };
  return INVOICE_STATUS[invoice.status];
}

/** "2026-12-07" → "7 Desember 2026" (tanggal kalender, tanpa geser zona waktu). */
export function invoiceDate(iso: string, month: "long" | "short" = "long") {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("id-ID", { day: "numeric", month, year: "numeric" });
}

/** Tujuan tombol "Faktur" di halaman transaksi: faktur yang sudah ada, atau buat baru. */
export function invoiceHrefFor(transaction: Pick<TransactionDetail, "id" | "invoice_links">) {
  const existing = transaction.invoice_links?.[0]?.invoice;
  return existing ? `/invoices/${existing.id}` : `/invoices/new?transactions=${transaction.id}`;
}

/** Transaksi yang boleh difakturkan: penjualan selesai (bukan open bill, batal, atau refund). */
export const canInvoice = (transaction: Pick<TransactionDetail, "transaction_type" | "status">) =>
  transaction.transaction_type === "sale" && transaction.status === "completed";

/** Pesan WhatsApp pengantar faktur (PDF dilampirkan manual). */
export const invoiceMessage = (invoice: Pick<InvoiceDetail, "invoice_number" | "bill_to_name" | "totals" | "due_date">, total: string) =>
  [
    `Yth. ${invoice.bill_to_name},`,
    `Berikut kami sampaikan faktur ${invoice.invoice_number} sebesar ${total}${invoice.due_date ? `, jatuh tempo ${invoiceDate(invoice.due_date)}` : ""}.`,
    "Terima kasih.",
  ].join("\n");
