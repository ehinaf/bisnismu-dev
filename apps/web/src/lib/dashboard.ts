import { formatCurrency } from "@/lib/format";
import { formatQuantity } from "@/lib/stock";
import type {
  DashboardAttentionItem,
  DashboardAttentionKind,
  DashboardOverview,
  DashboardPeriod,
} from "@/lib/types";

export const PERIODS: Array<{ value: DashboardPeriod; label: string }> = [
  { value: "today", label: "Hari ini" },
  { value: "week", label: "7 hari" },
  { value: "month", label: "Bulan ini" },
];

export const COMPARISON_LABELS: Record<DashboardOverview["comparisons"][number]["key"], string> = {
  yesterday: "kemarin",
  last_week: "minggu lalu",
  previous_week: "7 hari sebelumnya",
  previous_month: "bulan lalu",
};

const plural = (item: DashboardAttentionItem) => item.count.toLocaleString("id-ID");
const rupiah = (item: DashboardAttentionItem) => formatCurrency(item.amount ?? 0);

/** Kalimat, tindakan, dan halaman tujuan tiap butir "Perlu perhatian". */
export const ATTENTION: Record<
  DashboardAttentionKind,
  { title: (item: DashboardAttentionItem) => string; action: string; href: string }
> = {
  shift_stale: { title: () => "Shift dari hari sebelumnya belum ditutup", action: "Tutup shift", href: "/cashdrawer" },
  drawer_closed: { title: () => "Laci belum dibuka", action: "Buka shift", href: "/cashdrawer" },
  cash_difference: {
    title: (i) =>
      `Selisih kas: ${Number(i.amount) < 0 ? "kurang" : "lebih"} ${formatCurrency(Math.abs(Number(i.amount)))}`,
    action: "Periksa shift",
    href: "/cashdrawer",
  },
  stock_out: { title: (i) => `${plural(i)} barang habis`, action: "Lihat stok", href: "/stock?status=out" },
  stock_low: { title: (i) => `${plural(i)} barang menipis`, action: "Lihat stok", href: "/stock?status=low" },
  held_orders: {
    title: (i) => `${plural(i)} order ditahan lebih dari 2 jam (${rupiah(i)})`,
    action: "Lihat order",
    href: "/tables",
  },
  supplier_overdue: {
    title: (i) => `${plural(i)} tagihan supplier lewat jatuh tempo (${rupiah(i)})`,
    action: "Bayar",
    href: "/purchases?bayar=overdue",
  },
  supplier_due: {
    title: (i) => `${plural(i)} tagihan supplier jatuh tempo dalam 3 hari (${rupiah(i)})`,
    action: "Lihat tagihan",
    href: "/purchases?bayar=unpaid",
  },
  delivery_late: {
    title: (i) => `${plural(i)} pesanan supplier belum lengkap setelah 7 hari`,
    action: "Lihat pesanan",
    href: "/purchases?status=incoming",
  },
  kasbon_overdue: {
    title: (i) => `${plural(i)} kasbon lewat jatuh tempo (${rupiah(i)})`,
    action: "Tagih",
    href: "/customers?filter=overdue",
  },
  kasbon_due: {
    title: (i) => `${plural(i)} kasbon jatuh tempo dalam 3 hari (${rupiah(i)})`,
    action: "Lihat kasbon",
    href: "/customers?filter=debt",
  },
  booking_late: { title: (i) => `${plural(i)} booking lewat jadwal`, action: "Lihat booking", href: "/bookings" },
  booking_pending: {
    title: (i) => `${plural(i)} booking menunggu konfirmasi`,
    action: "Konfirmasi",
    href: "/bookings",
  },
  booking_unpaid: {
    title: (i) => `${plural(i)} booking selesai belum dibayar`,
    action: "Lihat booking",
    href: "/bookings",
  },
  commission_unpaid: {
    title: (i) => `Komisi ${plural(i)} karyawan belum dibayar (${rupiah(i)})`,
    action: "Bayar komisi",
    href: "/bookings?tab=commission",
  },
  preorder_late: {
    title: (i) => `${plural(i)} pesanan lewat jadwal belum diselesaikan (${rupiah(i)})`,
    action: "Lihat pesanan",
    href: "/preorders",
  },
  preorder_soon: {
    title: (i) => `${plural(i)} pesanan diantar hari ini & besok (${rupiah(i)})`,
    action: "Siapkan bahan",
    href: "/preorders?tab=needs",
  },
};

const dateLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** Ringkasan untuk dikirim lewat WhatsApp (mis. laporan tutup hari ke pemilik). */
export function summaryMessage(data: DashboardOverview, businessName: string | null, scopeName: string) {
  const { metrics, range } = data;
  const period = range.from === range.to ? dateLabel(range.to) : `${dateLabel(range.from)} – ${dateLabel(range.to)}`;
  const time = new Date(data.generated_at).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: data.timezone,
  });
  const lines = [
    `*Ringkasan ${businessName ?? "usaha"}* — ${scopeName}`,
    `${period} (per ${time})`,
    "",
    `Penjualan: ${formatCurrency(metrics.sales)}`,
    `Transaksi: ${metrics.transaction_count} (rata-rata ${formatCurrency(metrics.average)})`,
    `Laba kotor: ${formatCurrency(metrics.gross_profit)}`,
    `Pengeluaran: ${formatCurrency(metrics.expenses ?? 0)}`,
    `Laba bersih: ${formatCurrency(metrics.net_profit ?? 0)}`,
  ];
  if (data.payment_methods.length) {
    lines.push("", "*Cara bayar*", ...data.payment_methods.map((m) => `• ${m.channel_name}: ${formatCurrency(m.total_amount)}`));
  }
  if (data.top_items.length) {
    lines.push(
      "",
      "*Terlaris*",
      ...data.top_items.slice(0, 3).map((i) => `• ${i.item_name} (${formatQuantity(i.total_qty)})`),
    );
  }
  const voids = data.staff.reduce((n, s) => n + s.void_count, 0);
  const refunds = data.staff.reduce((n, s) => n + s.refund_count, 0);
  if (voids || refunds) lines.push("", `Pembatalan: ${voids} · Refund: ${refunds}`);
  return lines.join("\n");
}
