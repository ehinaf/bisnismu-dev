import { formatCurrency } from "@/lib/format";
import { formatQuantity } from "@/lib/stock";
import type {
  DashboardActivity,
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
};

type Activity = DashboardActivity["items"][number];

const ACTIVITY_LABELS: Record<string, string> = {
  void_transaction: "Membatalkan transaksi",
  cancel_open_bill: "Membatalkan order ditahan",
  refund_transaction: "Refund",
  update_item_price: "Mengubah harga",
  update_outlet_item_price: "Mengubah harga outlet",
  adjust_stock: "Menyesuaikan stok",
  update_expense: "Mengubah pengeluaran",
  delete_expense: "Menghapus pengeluaran",
  cancel_purchase_payment: "Membatalkan pembayaran supplier",
  return_purchase_order: "Retur ke supplier",
  cancel_commission_payment: "Membatalkan pembayaran komisi",
  create_user: "Menambah pengguna",
  update_user: "Mengubah pengguna",
  update_user_permissions: "Mengubah izin",
  change_password: "Mengganti password",
  cash_movement: "Kas masuk/keluar manual",
  cancel_receivable_payment: "Membatalkan cicilan kasbon",
  reset_password: "Reset password dari server",
};

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);
const amountText = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? formatCurrency(value) : null;

/** Satu baris "Aktivitas sensitif": apa, terhadap apa, dan rinciannya. */
export function describeActivity(entry: Activity) {
  const before = entry.old_value ?? {};
  const after = entry.new_value ?? {};
  const details: string[] = [];
  const change = (key: string, label: string) => {
    const from = amountText(before[key]);
    const to = amountText(after[key]);
    if (to && from !== to) details.push(from ? `${label} ${from} → ${to}` : `${label} ${to}`);
  };

  switch (entry.action) {
    case "void_transaction":
    case "cancel_open_bill":
      if (entry.subject?.amount) details.push(formatCurrency(entry.subject.amount));
      break;
    case "refund_transaction":
      if (amountText(after.amount)) details.push(amountText(after.amount)!);
      break;
    case "update_item_price":
      change("base_price", "Harga jual");
      change("cost_price", "Modal");
      change("price_adjustment", "Selisih harga");
      change("cost_adjustment", "Selisih modal");
      break;
    case "update_outlet_item_price":
      change("price", "Harga");
      break;
    case "adjust_stock": {
      const from = text(before.quantity_on_hand);
      const to = text(after.quantity_on_hand);
      if (from && to) details.push(`Stok ${formatQuantity(from)} → ${formatQuantity(to)}`);
      break;
    }
    case "cash_movement":
      if (amountText(after.amount)) {
        details.push(`${after.flow_type === "cash_in" ? "Masuk" : "Keluar"} ${amountText(after.amount)}`);
      }
      break;
    case "update_expense":
      change("amount", "Nominal");
      break;
    case "delete_expense":
    case "cancel_purchase_payment":
    case "cancel_commission_payment":
    case "cancel_receivable_payment":
      if (amountText(before.amount)) details.push(amountText(before.amount)!);
      break;
    default:
      break;
  }
  const reason = text(after.reason);
  if (reason) details.push(`“${reason}”`);

  return {
    title: ACTIVITY_LABELS[entry.action] ?? entry.action,
    subject: entry.subject?.label ?? text(before.description) ?? null,
    href: entry.subject?.href ?? null,
    detail: details.join(" · "),
  };
}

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
