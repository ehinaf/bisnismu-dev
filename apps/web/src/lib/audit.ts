import { formatCurrency } from "@/lib/format";
import { formatQuantity } from "@/lib/stock";
import type { AuditLogEntry, DashboardActivity } from "@/lib/types";

/** Nama aksi audit (common/audit/audit-log.ts di API) dalam bahasa pemilik usaha. */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  void_transaction: "Membatalkan transaksi",
  cancel_open_bill: "Membatalkan order ditahan",
  refund_transaction: "Refund",
  update_item_price: "Mengubah harga",
  import_items: "Mengimpor produk",
  update_outlet_item_price: "Mengubah harga outlet",
  create_price_tier: "Menambah harga grosir",
  update_price_tier: "Mengubah harga grosir",
  delete_price_tier: "Menghapus harga grosir",
  set_item_recipe: "Mengubah resep",
  set_bundle_components: "Mengubah isi paket",
  update_item_commission: "Mengubah komisi produk",
  create_modifier_group: "Menambah grup pilihan",
  update_modifier_group: "Mengubah grup pilihan",
  delete_modifier_group: "Menghapus grup pilihan",
  create_modifier: "Menambah pilihan",
  update_modifier: "Mengubah pilihan",
  adjust_stock: "Menyesuaikan stok",
  create_stock_transfer: "Membuat transfer stok",
  send_stock_transfer: "Mengirim transfer stok",
  receive_stock_transfer: "Menerima transfer stok",
  cancel_stock_transfer: "Membatalkan transfer stok",
  create_stock_opname: "Memulai stok opname",
  update_stock_opname: "Mengisi stok opname",
  complete_stock_opname: "Menyelesaikan stok opname",
  cancel_stock_opname: "Membatalkan stok opname",
  cash_movement: "Kas masuk/keluar manual",
  cancel_receivable_payment: "Membatalkan cicilan kasbon",
  update_expense: "Mengubah pengeluaran",
  delete_expense: "Menghapus pengeluaran",
  pay_commission: "Membayar komisi",
  adjust_commission: "Mengoreksi komisi",
  cancel_commission_payment: "Membatalkan pembayaran komisi",
  create_purchase_order: "Membuat pembelian",
  update_purchase_order: "Mengubah pembelian",
  order_purchase_order: "Memesan ke supplier",
  receive_purchase_order: "Menerima barang pembelian",
  cancel_purchase_order: "Membatalkan pembelian",
  close_purchase_order: "Menutup pembelian",
  pay_purchase_order: "Membayar supplier",
  cancel_purchase_payment: "Membatalkan pembayaran supplier",
  return_purchase_order: "Retur ke supplier",
  refund_purchase_order: "Menerima refund supplier",
  create_user: "Menambah pengguna",
  update_user: "Mengubah pengguna",
  update_user_permissions: "Mengubah izin",
  set_pin: "Mengatur PIN",
  change_password: "Mengganti password",
  reset_password: "Reset password dari server",
  create_discount: "Membuat promo",
  update_discount: "Mengubah promo",
  delete_discount: "Menghapus promo",
  create_voucher: "Membuat voucher",
  update_voucher: "Mengubah voucher",
  update_loyalty_program: "Mengubah program loyalti",
  create_payment_channel: "Menambah metode bayar",
  update_payment_channel: "Mengubah metode bayar",
  create_tax: "Menambah pajak/biaya",
  update_tax: "Mengubah pajak/biaya",
  update_sales_target: "Mengubah target penjualan",
  cancel_invoice: "Membatalkan faktur",
  create_booking: "Membuat booking",
  update_booking: "Mengubah booking",
};

export type AuditGroupId =
  | "sales"
  | "product"
  | "stock"
  | "money"
  | "purchase"
  | "access"
  | "promo"
  | "settings"
  | "booking";

/** Kelompok filter Log Aktivitas — tiap kelompok dikirim ke API sebagai daftar aksi. */
export const AUDIT_GROUPS: Array<{ id: AuditGroupId; label: string; actions: string[] }> = [
  {
    id: "sales",
    label: "Batal & refund",
    actions: ["void_transaction", "cancel_open_bill", "refund_transaction", "cancel_invoice"],
  },
  {
    id: "product",
    label: "Produk & harga",
    actions: [
      "update_item_price",
      "import_items",
      "update_outlet_item_price",
      "create_price_tier",
      "update_price_tier",
      "delete_price_tier",
      "set_item_recipe",
      "set_bundle_components",
      "update_item_commission",
      "create_modifier_group",
      "update_modifier_group",
      "delete_modifier_group",
      "create_modifier",
      "update_modifier",
    ],
  },
  {
    id: "stock",
    label: "Stok",
    actions: [
      "adjust_stock",
      "create_stock_transfer",
      "send_stock_transfer",
      "receive_stock_transfer",
      "cancel_stock_transfer",
      "create_stock_opname",
      "update_stock_opname",
      "complete_stock_opname",
      "cancel_stock_opname",
    ],
  },
  {
    id: "money",
    label: "Kas & keuangan",
    actions: [
      "cash_movement",
      "cancel_receivable_payment",
      "update_expense",
      "delete_expense",
      "pay_commission",
      "adjust_commission",
      "cancel_commission_payment",
    ],
  },
  {
    id: "purchase",
    label: "Pembelian",
    actions: [
      "create_purchase_order",
      "update_purchase_order",
      "order_purchase_order",
      "receive_purchase_order",
      "cancel_purchase_order",
      "close_purchase_order",
      "pay_purchase_order",
      "cancel_purchase_payment",
      "return_purchase_order",
      "refund_purchase_order",
    ],
  },
  {
    id: "access",
    label: "Pengguna & akses",
    actions: ["create_user", "update_user", "update_user_permissions", "set_pin", "change_password", "reset_password"],
  },
  {
    id: "promo",
    label: "Promo",
    actions: [
      "create_discount",
      "update_discount",
      "delete_discount",
      "create_voucher",
      "update_voucher",
      "update_loyalty_program",
    ],
  },
  {
    id: "settings",
    label: "Pengaturan",
    actions: ["create_payment_channel", "update_payment_channel", "create_tax", "update_tax", "update_sales_target"],
  },
  { id: "booking", label: "Booking", actions: ["create_booking", "update_booking"] },
];

/** Aksi yang paling perlu diawasi pemilik — ditandai merah di daftar. */
export const AUDIT_ALERT_ACTIONS = new Set([
  "void_transaction",
  "cancel_open_bill",
  "refund_transaction",
  "update_item_price",
  "adjust_stock",
  "cash_movement",
  "delete_expense",
  "reset_password",
  "update_user_permissions",
]);

export const auditActionLabel = (action: string) => AUDIT_ACTION_LABELS[action] ?? action;

type Describable = Pick<AuditLogEntry, "action" | "old_value" | "new_value"> & {
  subject: DashboardActivity["items"][number]["subject"];
};

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);
const amountText = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? formatCurrency(value) : null;

/** Satu baris aktivitas: apa, terhadap apa, dan ringkasan rinciannya. */
export function describeActivity(entry: Describable) {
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
    case "pay_commission":
    case "pay_purchase_order":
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
    case "import_items":
      if (typeof after.created === "number") details.push(`${after.created.toLocaleString("id-ID")} produk baru`);
      if (typeof after.skipped === "number" && after.skipped > 0) details.push(`${after.skipped} dilewati`);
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
    default: {
      const from = text(before.status);
      const to = text(after.status);
      if (from && to && from !== to) details.push(`${statusLabel(from)} → ${statusLabel(to)}`);
      break;
    }
  }
  const reason = text(after.reason);
  if (reason) details.push(`“${reason}”`);

  return {
    title: auditActionLabel(entry.action),
    subject: entry.subject?.label ?? text(before.description) ?? text(after.name) ?? text(before.name) ?? null,
    href: entry.subject?.href ?? null,
    detail: details.join(" · "),
  };
}

// ------------------------------------------------------------ rincian lengkap

const FIELD_LABELS: Record<string, string> = {
  status: "Status",
  reason: "Alasan",
  total: "Total",
  total_amount: "Total",
  amount: "Nominal",
  base_price: "Harga jual",
  cost_price: "Modal",
  price: "Harga",
  price_adjustment: "Selisih harga",
  cost_adjustment: "Selisih modal",
  quantity_on_hand: "Stok",
  name: "Nama",
  code: "Kode",
  value: "Nilai",
  role: "Peran",
  email: "Email",
  is_active: "Aktif",
  rate: "Tarif",
  channel: "Metode",
  flow_type: "Arah kas",
  description: "Keterangan",
  notes: "Catatan",
  scheduled_at: "Jadwal",
  transaction_number: "No. transaksi",
  invoice_number: "No. faktur",
  bill_to_name: "Faktur kepada",
  transactions: "Transaksi",
  po_number: "No. pembelian",
  booking_number: "No. booking",
  transfer_number: "No. transfer",
  opname_number: "No. opname",
  pin_set: "PIN diatur",
  min_qty: "Jumlah minimal",
  min_select: "Minimal pilih",
  max_select: "Maksimal pilih",
  is_required: "Wajib",
  selection_type: "Jenis pilihan",
  ingredient_qty: "Potong bahan",
  permissions: "Izin",
  items: "Barang",
  lines: "Baris",
  differences: "Selisih",
  entry_ids: "Entri komisi",
  created: "Produk baru",
  skipped: "Dilewati",
  opening_stock_lines: "Baris stok awal",
  new_categories: "Kategori baru",
  new_units: "Satuan baru",
};

const MONEY_FIELDS = new Set([
  "total",
  "total_amount",
  "amount",
  "base_price",
  "cost_price",
  "price",
  "price_adjustment",
  "cost_adjustment",
]);

const STATUS_LABELS: Record<string, string> = {
  completed: "Selesai",
  void: "Dibatalkan",
  refunded: "Direfund",
  partially_refunded: "Refund sebagian",
  open: "Terbuka",
  draft: "Draf",
  ordered: "Dipesan",
  sent: "Dikirim",
  received: "Diterima",
  partially_received: "Diterima sebagian",
  closed: "Ditutup",
  cancelled: "Dibatalkan",
  pending: "Menunggu",
  confirmed: "Dikonfirmasi",
  in_progress: "Dikerjakan",
  no_show: "Tidak datang",
};

const ROLE_LABELS: Record<string, string> = {
  owner: "Pemilik",
  admin: "Admin",
  manager: "Manajer",
  cashier: "Kasir",
  staff: "Staf",
};

export const roleLabel = (role: string) => ROLE_LABELS[role] ?? role;
const statusLabel = (status: string) => STATUS_LABELS[status] ?? status;

function formatValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (Array.isArray(value)) {
    if (value.length > 0 && value.length <= 10 && value.every((v) => typeof v === "string")) return value.join(", ");
    return value.length === 0 ? "—" : `${value.length.toLocaleString("id-ID")} data`;
  }
  if (typeof value === "object") return "(rincian)";
  if (MONEY_FIELDS.has(key) && (typeof value === "string" || typeof value === "number")) {
    return formatCurrency(value);
  }
  if (key === "status") return statusLabel(String(value));
  if (key === "role") return roleLabel(String(value));
  if (key === "flow_type") return value === "cash_in" ? "Masuk" : value === "cash_out" ? "Keluar" : String(value);
  if (key === "quantity_on_hand" || key === "min_qty" || key === "ingredient_qty") return formatQuantity(String(value));
  if (key === "scheduled_at" && typeof value === "string") {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    }
  }
  return String(value);
}

// Id internal tidak berguna bagi pemilik.
const HIDDEN_FIELDS = new Set(["refund_id", "id", "item_id", "variant_id", "outlet_id", "ingredient_item_id"]);

/** Semua isian yang tercatat, sebelum → sesudah, untuk dialog rincian. */
export function auditChanges(entry: Pick<AuditLogEntry, "old_value" | "new_value" | "subject">) {
  const before = entry.old_value ?? {};
  const after = entry.new_value ?? {};
  // Nomor dokumen yang sudah tampil sebagai "Data" tidak diulang.
  const repeatsSubject = (k: string) =>
    !!entry.subject && [before[k], after[k]].every((v) => v === undefined || v === entry.subject!.label);
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (k) => !HIDDEN_FIELDS.has(k) && !repeatsSubject(k),
  );
  return keys.map((key) => {
    const hasBefore = key in before;
    const hasAfter = key in after;
    return {
      key,
      label: FIELD_LABELS[key] ?? key.replace(/_/g, " "),
      before: hasBefore ? formatValue(key, before[key]) : null,
      after: hasAfter ? formatValue(key, after[key]) : null,
      changed: hasBefore && hasAfter && JSON.stringify(before[key]) !== JSON.stringify(after[key]),
    };
  });
}
