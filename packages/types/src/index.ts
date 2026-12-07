// Kontrak JSON API BisnisMu (respons & payload). Angka uang/qty dikirim sebagai
// string Decimal (serialisasi Prisma.Decimal) — jangan dihitung sebagai float.
// Dipakai apps/web; nanti juga SDK/aplikasi lain. Hanya tipe, tanpa kode runtime.

// Bentuk minimal respons API yang dipakai UI — tidak mencoba mencerminkan
// seluruh kolom tabel backend, hanya field yang benar-benar dirender/dipakai.

export interface SaleUnit {
  symbol: string;
  allow_decimal: boolean;
}

export interface CatalogItem {
  /** Satuan jual; null = tanpa satuan (dihitung per buah). */
  unit: SaleUnit | null;
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  category_id: string | null;
  base_price: string;
  image_url: string | null;
  pricing_type: PricingType;
  item_type: ItemType;
  track_stock: boolean;
  use_recipe: boolean;
  // >0 → kasir harus memilih opsi lewat pemilih item sebelum masuk keranjang.
  variant_count: number;
  modifier_group_count: number;
  commission_type: CommissionType | null;
  commission_value: string;
  /** Perkiraan lama layanan (menit) — dipakai form booking. */
  duration_minutes: number | null;
  /** Varian aktif yang punya barcode — scan langsung memasukkan varian itu. */
  variant_barcodes: Array<{ id: string; name: string; barcode: string; price_adjustment: string }>;
}

// GET /catalog/items/:id/variants — pengelolaan varian di halaman Produk.
export interface ItemVariant {
  id: string;
  item_id: string;
  name: string;
  sku_suffix: string | null;
  barcode: string | null;
  /** Selisih dari harga dasar item (Decimal string, boleh negatif). */
  price_adjustment: string;
  cost_adjustment: string;
  is_active: boolean;
}

// GET /catalog/items/:id/pos-options — pilihan untuk pemilih item di kasir.
export interface PosItemOptions {
  id: string;
  name: string;
  base_price: string;
  pricing_type: PricingType;
  description: string | null;
  /** Satuan jual; null = tanpa satuan (dihitung per buah). */
  unit: SaleUnit | null;
  variants: Array<{ id: string; name: string; price_adjustment: string }>;
  modifier_groups: Array<{
    id: string;
    name: string;
    selection_type: "single" | "multiple";
    is_required: boolean;
    min_select: number;
    max_select: number;
    modifiers: Array<{ id: string; name: string; price_adjustment: string }>;
  }>;
}

export type TaxKind = "tax" | "service_charge";

export interface Tax {
  id: string;
  name: string;
  /** Persen atas subtotal ("11" = 11%). */
  rate: string;
  tax_kind: TaxKind;
  is_active: boolean;
}

export type RoundingMode =
  | "none"
  | "nearest_100"
  | "up_100"
  | "nearest_500"
  | "up_500"
  | "nearest_1000";

// GET/PATCH /tenant/settings — feature flags & pengaturan struk.
/** Warna tema aplikasi yang bisa dipilih pemilik; "blue" = bawaan. */
export type ThemeColor = "blue" | "teal" | "green" | "purple" | "pink" | "graphite";

export interface BusinessSettings {
  receipt_header: string | null;
  receipt_footer: string | null;
  default_tax_id: string | null;
  rounding: RoundingMode;
  low_stock_alert: boolean;
  enable_tables: boolean;
  enable_bookings: boolean;
  enable_kasbon: boolean;
  /** Jatuh tempo kasbon baru dalam hari; 0 = tanpa jatuh tempo. */
  kasbon_due_days: number;
  enable_loyalty: boolean;
  enable_commission: boolean;
  /** Pesanan berjadwal + DP (catering, kue pesanan). */
  enable_preorders: boolean;
  receipt_via_whatsapp: boolean;
  theme_color: ThemeColor;
  /** Logo usaha untuk faktur ("/uploads/..." — tampilkan lewat assetUrl). */
  logo_url: string | null;
}

// GET/PATCH /tenant/business
export interface Business {
  id: string;
  name: string;
  business_type: string | null;
  email?: string | null;
  phone: string | null;
  address: string | null;
  timezone: string;
}

export type ItemType = "product" | "service" | "bundle" | "ingredient";
export type PricingType = "fixed" | "per_unit" | "per_duration" | "tiered" | "open";

export interface ItemDetail {
  id: string;
  name: string;
  category_id: string | null;
  unit_id: string | null;
  sku: string | null;
  barcode: string | null;
  description: string | null;
  item_type: ItemType;
  pricing_type: PricingType;
  base_price: string;
  cost_price: string;
  track_stock: boolean;
  use_recipe: boolean;
  image_url: string | null;
  is_active: boolean;
  commission_type: CommissionType | null;
  commission_value: string;
  duration_minutes: number | null;
}

export type CommissionType = "percentage" | "fixed";

// GET /tenant/staff — karyawan aktif untuk dipilih sebagai pengerja layanan.
export interface StaffOption {
  id: string;
  name: string;
  role: string;
}

export interface Category {
  id: string;
  name: string;
  parent_id: string | null;
  sort_order: number;
}

export interface Unit {
  id: string;
  name: string;
  symbol: string;
  allow_decimal: boolean;
}

export interface Outlet {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  is_active: boolean;
}

export type TableStatus = "available" | "occupied" | "reserved" | "inactive";

export interface DiningTable {
  id: string;
  outlet_id: string;
  name: string;
  area: string | null;
  capacity: number | null;
  status: TableStatus;
}

export interface OpenBillTransaction {
  id: string;
  transaction_number: string;
  dining_table_id: string | null;
  status: string;
  guest_count: number | null;
  subtotal: string;
  total: string;
  notes?: string | null;
  created_at: string;
  items: TransactionItemDetail[];
  /** Pelanggan yang dicatat saat order ditahan (kasbon & poin butuh ini). */
  customer?: { id: string; name: string; phone: string | null; loyalty_points: number } | null;
  /** Kasir yang menahan / membuka order. */
  cashier?: { id: string; name: string } | null;
}

export interface PaymentChannel {
  id: string;
  name: string;
  channel_type: string;
  /** MDR dalam persen ("0.7" = 0,7%). */
  fee_percentage: string;
  fee_fixed: string;
  is_active: boolean;
  sort_order: number;
}

// Hasil POST /transactions/quote & /transactions/:id/quote — angka final dari
// server (diskon otomatis, voucher, pajak, pembulatan) sebelum pembayaran.
export interface CheckoutQuote {
  /** Harga per baris keranjang (urutan sama dengan permintaan); tidak ada pada quote open bill. */
  lines?: { unit_price: string; subtotal: string }[];
  subtotal: string;
  discount_total: string;
  discounts: { name: string; amount: string }[];
  voucher: { code: string; amount: string } | null;
  loyalty_points_redeemed: number;
  loyalty_discount: string;
  tax_total: string;
  service_charge_total: string;
  delivery_fee: string;
  rounding_adjustment: string;
  total: string;
  /** Hanya untuk pesanan: DP yang sudah diterima & sisa yang dibayar saat pelunasan. */
  deposit_total?: string;
  amount_due?: string;
}

export interface TransactionItemDetail {
  id: string;
  item_name_snapshot: string;
  variant_name_snapshot: string | null;
  modifiers: Array<{ modifier_name_snapshot: string }>;
  notes?: string | null;
  item_id?: string | null;
  /** Satuan jual item saat ini — hanya ikut di GET /transactions/open. */
  item?: { unit: SaleUnit | null } | null;
  /** Karyawan pengerja (komisi); null = belum dipilih. */
  served_by?: string | null;
  quantity: string;
  unit_price: string;
  subtotal: string;
}

export interface PaymentDetail {
  id: string;
  channel_name_snapshot: string;
  amount: string;
  is_receivable?: boolean;
  /** DP pesanan yang diterima sebelum pelunasan. */
  is_deposit?: boolean;
  reference_number?: string | null;
  payment_channel?: { channel_type: string } | null;
}

export type TransactionStatus = "open" | "pending" | "completed" | "void" | "refunded" | "partially_refunded";

export type TransactionType = "sale" | "refund";

export interface TransactionDetail {
  id: string;
  transaction_number: string;
  receipt_token: string;
  transaction_type: TransactionType;
  status: TransactionStatus;
  void_reason: string | null;
  notes: string | null;
  // Struk refund → penjualan asli; penjualan asli → daftar refund-nya.
  reference_transaction: { id: string; transaction_number: string } | null;
  refund_transactions: Array<{ id: string; transaction_number: string; total: string; created_at: string }>;
  subtotal: string;
  discount_total?: string;
  tax_total: string;
  service_charge_total: string;
  rounding_adjustment: string;
  total: string;
  amount_paid: string;
  change_due: string;
  created_at: string;
  completed_at?: string | null;
  items: TransactionItemDetail[];
  payments: PaymentDetail[];
  customer?: { id: string; name: string; phone: string | null; loyalty_points: number } | null;
  cashier?: { id: string; name: string } | null;
  loyalty_point_entries?: Array<{ entry_type: "earn" | "redeem" | "adjustment" | "expired"; points: number }>;
  /** Faktur berlaku yang mencantumkan transaksi ini (maks. satu). */
  invoice_links?: Array<{ invoice: { id: string; invoice_number: string } }>;
}

// Baris GET /transactions (halaman Riwayat) — penjualan & refund (total negatif).
export interface TransactionHistoryRow {
  id: string;
  transaction_number: string;
  transaction_type: TransactionType;
  status: TransactionStatus;
  reference_transaction: { transaction_number: string } | null;
  total: string;
  /** Total potongan (promo + voucher + poin); negatif pada transaksi refund. */
  discount_total: string;
  created_at: string;
  void_reason: string | null;
  customer: { name: string | null } | null;
  payments: Array<{ channel_name_snapshot: string; amount: string; is_receivable: boolean }>;
}

export interface DailySalesRow {
  sales_date: string;
  transaction_count: number;
  gross_sales: string;
  total_discounts: string;
  total_taxes: string;
  gross_profit: string;
}

export interface TopItemRow {
  item_id: string | null;
  item_name: string;
  /** Satuan produk (kg, pcs); null bila produk tanpa satuan. */
  unit_symbol: string | null;
  total_qty: string;
  total_revenue: string;
  /** HPP saat terjual; "0" bila harga modal belum diisi. */
  total_cost: string;
}

export interface PaymentMethodRow {
  channel_name: string;
  /** Jenis kanal; "receivable" = kasbon (uangnya belum diterima). */
  channel_type: string;
  transaction_count: number;
  total_amount: string;
}

export interface ProfitLossSummary {
  transaction_count: number;
  gross_sales: string;
  total_discounts: string;
  total_taxes: string;
  gross_profit: string;
  total_expenses: string;
  expenses_by_category: ExpenseByCategoryRow[];
  net_profit: string;
}

export interface ExpenseByCategoryRow {
  category_id: string | null;
  category_name: string;
  total_amount: string;
}

export interface Customer {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  birthday: string | null;
  loyalty_points: number;
  total_spent: string;
  visit_count: number;
  credit_limit: string;
  notes: string | null;
  created_at: string;
}

/** GET /customers — pelanggan beserta ringkasan kasbon & kunjungan terakhir. */
export interface CustomerListRow extends Customer {
  receivable_outstanding: string;
  receivable_overdue: string;
  receivable_oldest_at: string | null;
  receivable_next_due_date: string | null;
  last_visit_at: string | null;
}

/** GET /customers/:id/transactions — refund bernilai negatif. */
export interface CustomerPurchase {
  id: string;
  transaction_number: string;
  transaction_type: TransactionType;
  status: TransactionStatus;
  total: string;
  created_at: string;
  completed_at: string | null;
  outlet: { name: string };
  items: Array<{ id: string; item_name_snapshot: string; variant_name_snapshot: string | null; quantity: string }>;
  payments: Array<{ channel_name_snapshot: string; is_receivable: boolean }>;
}

export interface LoyaltyProgram {
  points_per_amount: string;
  point_value: string;
  min_redeem_points: number;
  is_active: boolean;
}

export interface LoyaltyPointEntry {
  id: string;
  entry_type: "earn" | "redeem" | "adjustment" | "expired";
  points: number;
  notes: string | null;
  created_at: string;
  transaction: { id: string; transaction_number: string; status: TransactionStatus } | null;
}

export type CashFlowType = "cash_in" | "cash_out";

export interface CashDrawerMovement {
  id: string;
  flow_type: CashFlowType;
  amount: string;
  reason: string;
  created_at: string;
  creator?: { id: string; name: string } | null;
}

/** Ringkasan sesi laci (GET /cashdrawer/current & /:id) — angka dari server. */
export interface CashDrawerSummary {
  opening_balance: string;
  /** Tunai diterima − kembalian (refund tunai mengurangi). */
  cash_sales: string;
  cash_in: string;
  cash_out: string;
  /** opening + cash_sales + cash_in − cash_out — sama dengan rumus tutup shift. */
  expected_balance: string;
  sale_count: number;
  sales_total: string;
  refund_count: number;
  refund_total: string;
  /** channel_type "receivable" = kasbon. Tunai sudah bersih dari kembalian. */
  by_method: Array<{ name: string; channel_type: string; total: string; count: number }>;
}

export interface CashDrawerSession {
  id: string;
  outlet_id: string;
  status: "open" | "closed";
  opening_balance: string;
  closing_balance: string | null;
  expected_balance: string | null;
  opened_at: string;
  closed_at: string | null;
  notes: string | null;
  movements?: CashDrawerMovement[];
  opener?: { id: string; name: string } | null;
  closer?: { id: string; name: string } | null;
  summary?: CashDrawerSummary;
}

export type ReceivableStatus = "outstanding" | "partially_paid" | "paid" | "written_off";

export interface ReceivablePayment {
  id: string;
  amount: string;
  payment_method: string;
  paid_at: string;
  notes: string | null;
  paid_to_drawer: boolean;
  /** Terisi bila cicilan dibatalkan — tidak lagi dihitung di amount_paid. */
  deleted_at: string | null;
  cancel_reason: string | null;
}

export interface CustomerReceivable {
  id: string;
  transaction_id: string | null;
  amount: string;
  amount_paid: string;
  status: ReceivableStatus;
  due_date: string | null;
  created_at: string;
  payments: ReceivablePayment[];
}

// GET /transactions/:id/refundable — baris yang masih bisa di-refund.
export interface RefundableLine {
  transaction_item_id: string;
  item_name: string;
  quantity: string;
  refunded_quantity: string;
  remaining_quantity: string;
  unit_price: string;
  restockable: boolean;
}

// POST /transactions/:id/refund/quote — angka refund dari server.
export interface RefundQuote {
  amount: string;
  receivable_reduction: string;
  paid_out: string;
  is_final: boolean;
}

// GET /tenant/users — halaman Pengaturan (izin pengguna).
export type UserRole = "owner" | "admin" | "manager" | "cashier" | "staff";

export interface BusinessUser {
  id: string;
  name: string;
  email: string | null;
  role: UserRole;
  is_active: boolean;
  /** PIN login cepat sudah diatur (nilainya tidak pernah dikirim). */
  has_pin: boolean;
  permissions: string[];
}

// GET /public/receipts/:token — struk publik (tanpa data pelanggan/kasir).
export interface PublicReceipt {
  business_name: string;
  receipt_header: string | null;
  receipt_footer: string | null;
  outlet: { name: string; address: string | null; phone: string | null };
  transaction_number: string;
  transaction_type: TransactionType;
  status: TransactionStatus;
  date: string;
  reference_number: string | null;
  items: Array<{
    name: string;
    variant: string | null;
    modifiers: string[];
    quantity: string;
    unit_price: string;
    subtotal: string;
  }>;
  subtotal: string;
  /** Potongan per promo/voucher/poin; kosong pada struk refund. */
  discounts: Array<{ name: string; amount: string }>;
  discount_total: string;
  tax_total: string;
  service_charge_total: string;
  delivery_fee: string;
  rounding_adjustment: string;
  total: string;
  change_due: string;
  payments: Array<{ method: string; amount: string }>;
}

// GET /inventory?outlet_id= — halaman Stok (item bervarian tampil per varian).
export interface InventoryRow {
  id: string;
  item_id: string;
  variant_id: string | null;
  item_name: string;
  variant_name: string | null;
  sku: string | null;
  /** Barcode varian untuk baris varian, selain itu barcode item. */
  barcode: string | null;
  unit_symbol: string | null;
  allow_decimal: boolean;
  /** Decimal string (NUMERIC 14,3). */
  quantity_on_hand: string;
  reorder_level: string;
  updated_at: string;
}

export type StockMovementType =
  | "purchase_in"
  | "sale_out"
  | "recipe_out"
  | "adjustment"
  | "return_in"
  | "return_out"
  | "transfer_in"
  | "transfer_out"
  | "waste"
  | "production_in";

// GET /inventory/movements?outlet_id=&item_id=
export interface StockMovementRow {
  id: string;
  inventory_id: string;
  movement_type: StockMovementType;
  /** Positif = masuk, negatif = keluar. */
  quantity: string;
  reference_type: string | null;
  notes: string | null;
  created_at: string;
  inventory: { item: { name: string }; variant: { name: string } | null };
  creator: { name: string } | null;
}

// GET /inventory/movements/history — satu halaman riwayat stok outlet.
export interface StockHistoryPage {
  rows: Array<
    Omit<StockMovementRow, "inventory"> & {
      inventory: {
        item: { name: string; sku: string | null; unit: { symbol: string } | null };
        variant: { name: string } | null;
      };
    }
  >;
  total: number;
  page: number;
  page_size: number;
  /** Petugas yang punya pergerakan pada rentang & filter ini. */
  actors: Array<{ id: string; name: string }>;
}

export type StockTransferStatus = "draft" | "sent" | "received" | "cancelled";

export interface StockTransfer {
  id: string;
  transfer_number: string;
  status: StockTransferStatus;
  notes: string | null;
  created_at: string;
  received_at: string | null;
  from_outlet: { id: string; name: string };
  to_outlet: { id: string; name: string };
  items: Array<{ id: string; quantity: string; item: { name: string }; variant: { name: string } | null }>;
}

export interface OutletItemPrice {
  outlet_id: string;
  item_id: string;
  variant_id: string;
  price: string;
  item: { id: string; name: string; base_price: string };
  variant: { id: string; name: string };
}

export type StockOpnameStatus = "draft" | "completed" | "cancelled";

export interface StockOpname {
  id: string;
  opname_number: string;
  status: StockOpnameStatus;
  notes: string | null;
  created_at: string;
  completed_at: string | null;
  outlet: { id: string; name: string };
  items: Array<{
    id: string;
    item_id: string;
    variant_id: string | null;
    system_qty: string;
    counted_qty: string;
    difference: string | null;
    /** null = belum dihitung (counted_qty masih salinan stok sistem). */
    counted_at: string | null;
    item: {
      id: string;
      name: string;
      sku: string | null;
      barcode: string | null;
      unit: { symbol: string; allow_decimal: boolean } | null;
    };
    variant: { id: string; name: string; barcode: string | null } | null;
  }>;
}

export interface ExpenseCategory {
  id: string;
  name: string;
}

export interface Supplier {
  id: string;
  name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
}

export type PurchaseOrderStatus = "draft" | "ordered" | "partially_received" | "received" | "cancelled";

export interface PurchaseOrder {
  id: string;
  po_number: string;
  status: PurchaseOrderStatus;
  /** Tagihan: barang diterima (harga nota) + sisa yang ditunggu. Decimal string. */
  total_amount: string;
  amount_paid: string;
  /** Jatuh tempo pembayaran ke supplier (YYYY-MM-DD…). */
  due_date: string | null;
  notes: string | null;
  created_at: string;
  ordered_at: string | null;
  received_at: string | null;
  outlet: { id: string; name: string };
  supplier: { id: string; name: string; phone: string | null; contact_person: string | null } | null;
  items: Array<{
    id: string;
    item_id: string;
    variant_id: string | null;
    quantity_ordered: string;
    quantity_received: string;
    /** Sudah diretur ke supplier (bagian dari yang diterima). */
    quantity_returned: string;
    unit_cost: string;
    item: { id: string; name: string; unit: { symbol: string } | null };
    variant: { id: string; name: string } | null;
  }>;
}

/** GET /procurement/incoming — PO yang ditunggu, TANPA harga beli (untuk kasir ber-izin). */
export interface IncomingPurchaseOrder {
  id: string;
  po_number: string;
  status: "ordered" | "partially_received";
  created_at: string;
  ordered_at: string | null;
  notes: string | null;
  outlet: { id: string; name: string };
  supplier: { id: string; name: string } | null;
  items: Array<{
    id: string;
    item_id: string;
    variant_id: string | null;
    quantity_ordered: string;
    quantity_received: string;
    item: { id: string; name: string; unit: { symbol: string } | null };
    variant: { id: string; name: string } | null;
  }>;
}

export type PayablesBucket = "no_due" | "not_due" | "overdue_1_30" | "overdue_31_60" | "overdue_60";

/** GET /procurement/payables — utang supplier per outlet (umur per hari ini). */
export interface PurchasePayables {
  as_of: string;
  range: { from: string; to: string };
  total: string;
  overdue: string;
  buckets: Record<PayablesBucket, string>;
  suppliers: Array<{ supplier_id: string | null; name: string; debt: string; overdue: string; count: number }>;
  orders: Array<{
    id: string;
    po_number: string;
    status: PurchaseOrderStatus;
    supplier: { id: string; name: string } | null;
    ordered_at: string;
    due_date: string | null;
    total_amount: string;
    amount_paid: string;
    outstanding: string;
    bucket: PayablesBucket;
    days_overdue: number;
  }>;
  period: {
    purchased: string;
    paid: string;
    refunded: string;
    payment_count: number;
    /** method "drawer" = tunai dari laci. */
    by_method: Array<{ method: string; total: string; count: number }>;
  };
}

export type PurchasePaymentMethod = "cash" | "transfer" | "other";

export interface PurchasePayment {
  id: string;
  /** Negatif = uang kembali dari supplier. */
  amount: string;
  method: PurchasePaymentMethod;
  paid_from_drawer: boolean;
  notes: string | null;
  paid_at: string;
  deleted_at: string | null;
  cancel_reason: string | null;
  creator: { id: string; name: string } | null;
}

/** GET /procurement/purchase-orders/:id */
export interface PurchaseOrderDetail extends Omit<PurchaseOrder, "supplier"> {
  supplier: (Supplier & { id: string }) | null;
  creator: { id: string; name: string } | null;
  /** Termasuk yang dibatalkan (deleted_at terisi). */
  payments: PurchasePayment[];
  /** Terbaru dulu. */
  receipts: Array<{
    /** return = diretur ke supplier (jumlah negatif). */
    kind: "receipt" | "return";
    reason: string | null;
    received_at: string;
    by: { id: string; name: string } | null;
    lines: Array<{ purchase_order_item_id: string | null; quantity: string; unit_cost: string | null }>;
  }>;
  /** Alasan saat PO ditutup dengan sisa yang tidak datang. */
  close_reason: string | null;
  /** Foto nota/faktur supplier; berkasnya di GET …/attachments/:id. */
  attachments: Array<{ id: string; created_at: string; creator: { id: string; name: string } | null }>;
}

/** GET /procurement/purchase-orders — PO aktif/belum lunas + PO terbaru; `next_before` untuk muat lebih lama. */
export interface PurchaseOrderPage {
  items: PurchaseOrder[];
  next_before: string | null;
}

export interface PurchaseSupplierStats {
  supplier_id: string;
  count: number;
  open: number;
  spent: string;
  debt: string;
  overdue: number;
  last_ordered_at: string | null;
}

/** GET /procurement/summary — dihitung dari seluruh PO. */
export interface PurchaseSummary {
  incoming: { count: number; value: string; late: number };
  drafts: { count: number; value: string };
  debt: { total: string; count: number; overdue: number };
  suppliers: PurchaseSupplierStats[];
}

/** GET /procurement/last-costs — harga beli terakhir per barang/varian per supplier. */
export interface PurchaseLastCost {
  item_id: string;
  variant_id: string | null;
  supplier_id: string | null;
  supplier_name: string | null;
  unit_cost: string;
  po_number: string;
  date: string;
}

export type BookingStatus = "pending" | "confirmed" | "in_progress" | "completed" | "cancelled" | "no_show";

export interface Booking {
  id: string;
  booking_number: string;
  outlet_id: string;
  customer_id: string | null;
  assigned_to: string | null;
  scheduled_at: string;
  duration_minutes: number;
  status: BookingStatus;
  notes: string | null;
  transaction_id: string | null;
  customer: { id: string; name: string | null; phone: string | null } | null;
  assignee: { id: string; name: string } | null;
  items: Array<{ id: string; item_id: string; variant_id: string | null; quantity: string; item: { id: string; name: string; base_price: string; duration_minutes: number | null; commission_type: CommissionType | null; commission_value: string; unit: SaleUnit | null }; variant: { id: string; name: string; price_adjustment: string } | null }>;
}

/** GET /bookings/summary — seluruh jadwal outlet, tidak terikat filter periode. */
export interface BookingSummary {
  today: number;
  pending: number;
  /** Belum dimulai padahal jadwalnya sudah lewat. */
  late: number;
  /** Sudah selesai tetapi belum dibayar. */
  unpaid: number;
}

export interface CommissionEntry {
  id: string;
  user_id: string;
  /** Negatif = potongan akibat refund / pembatalan. */
  amount: string;
  is_paid: boolean;
  paid_at: string | null;
  created_at: string;
  user: { id: string; name: string };
  transaction_item: {
    id: string;
    item_name_snapshot: string;
    variant_name_snapshot: string | null;
    subtotal: string;
    transaction: { id: string; transaction_number: string; status: TransactionStatus };
  };
}

/** Rincian satu pembayaran komisi (dipakai pratinjau, hasil bayar, dan riwayat). */
export interface CommissionBreakdown {
  /** Jumlah pekerjaan berkomisi. */
  jobs: number;
  gross: string;
  /** Angka positif yang mengurangi `gross`. */
  deductions: string;
  amount: string;
}

// GET /commissions/pay-preview/:userId
export interface CommissionPayPreview extends CommissionBreakdown {
  user_id: string;
  first_at: string;
  last_at: string;
}

// POST /commissions/pay
export interface CommissionPayment extends CommissionBreakdown {
  user_id: string;
  entry_count: number;
  paid_at: string;
  expense_id: string;
}

// GET /commissions/payments
export interface CommissionPaymentRecord extends CommissionBreakdown {
  user_id: string;
  name: string;
  paid_at: string;
  /** null = dibayar sebelum komisi dicatat sebagai pengeluaran. */
  expense: { id: string; outlet_name: string | null; from_drawer: boolean } | null;
}

export interface CommissionSummaryRow {
  user_id: string;
  name: string;
  earned: string;
  paid: string;
  balance: string;
  /** Negatif = potongan yang diambil dari komisi berikutnya. */
  payable: string;
  /** Komisi bersih tercatat & dibayarkan dalam periode filter (tanpa periode = seluruhnya). */
  period_amount: string;
  period_paid: string;
}

// GET /expenses?outlet_id=&from=&to=
export interface Expense {
  id: string;
  outlet_id: string | null;
  category_id: string | null;
  /** Decimal string. */
  amount: string;
  description: string | null;
  /** Kolom DATE — "2026-10-23T00:00:00.000Z"; pakai 10 karakter pertama. */
  expense_date: string;
  created_at: string;
  category: { name: string } | null;
  creator: { name: string } | null;
  /** Foto diambil lewat GET /expenses/:id/receipt (perlu login). */
  has_receipt: boolean;
  /** Pembayaran komisi: nominal & outlet terkunci, tidak bisa dihapus. */
  is_commission: boolean;
  /** null = tidak dibayar dari laci. `amount` = kas bersih yang keluar. */
  drawer: { amount: string; shift_open: boolean } | null;
}

export type DiscountType = "percentage" | "fixed_amount";
export type DiscountScope = "all_items" | "category" | "specific_items" | "min_purchase";

/** Syarat promo; hanya kunci yang relevan dengan scope yang disimpan server. */
export interface DiscountConditions {
  category_ids?: string[];
  item_ids?: string[];
  min_amount?: number;
  /** 0 = Minggu … 6 = Sabtu; kosong = setiap hari. */
  days_of_week?: number[];
  hour_start?: string;
  hour_end?: string;
}

// GET /promotion/discounts
export interface Discount {
  id: string;
  name: string;
  discount_type: DiscountType;
  value: string;
  scope: DiscountScope;
  conditions: DiscountConditions;
  start_date: string | null;
  end_date: string | null;
  is_active: boolean;
}

// GET /promotion/vouchers
export interface Voucher {
  id: string;
  code: string;
  discount_type: DiscountType;
  value: string;
  min_purchase: string;
  max_discount: string | null;
  usage_limit: number | null;
  usage_count: number;
  /** 0 = tanpa batas; hanya berlaku bila transaksi memilih pelanggan. */
  per_customer_limit: number;
  start_date: string | null;
  end_date: string | null;
  is_active: boolean;
}

/** Diskon yang sudah diberikan oleh satu promo/voucher (`id` null = promo tak tertaut). */
export interface PromotionUsage {
  id: string | null;
  total: string;
  transaction_count: number;
}

// GET /promotion/summary (owner/admin/manager)
export interface PromotionSummary {
  discounts: PromotionUsage[];
  vouchers: PromotionUsage[];
}

export interface ModifierDetail {
  id: string;
  name: string;
  /** Selisih harga (Decimal string, boleh negatif). */
  price_adjustment: string;
  /** Bahan yang stoknya ikut terpotong saat modifier terjual. */
  ingredient_item_id: string | null;
  ingredient_qty: string | null;
  is_active: boolean;
}

// GET /catalog/modifier-groups
export interface ModifierGroupDetail {
  id: string;
  name: string;
  selection_type: "single" | "multiple";
  is_required: boolean;
  min_select: number;
  max_select: number;
  modifiers: ModifierDetail[];
  /** Produk aktif yang memakai grup ini. */
  item_modifier_groups: Array<{ item_id: string }>;
  _count: { item_modifier_groups: number };
}

// GET /catalog/items/:id/price-tiers — harga grosir.
export interface PriceTier {
  id: string;
  item_id: string;
  variant_id: string | null;
  min_qty: string;
  max_qty: string | null;
  price: string;
}

// GET /dashboard — angka mengikuti aturan Laporan. Nilai uang = Decimal string.
export type DashboardPeriod = "today" | "week" | "month";

export interface DashboardMetrics {
  sales: string;
  transaction_count: number;
  average: string;
  gross_profit: string;
  /** null pada pembanding "hari ini": pengeluaran tidak punya jam. */
  expenses: string | null;
  net_profit: string | null;
}

export interface DashboardOverview {
  period: DashboardPeriod;
  range: { from: string; to: string };
  generated_at: string;
  timezone: string;
  /** false = usaha belum punya penjualan sama sekali. */
  has_data: boolean;
  metrics: DashboardMetrics;
  /** Dipotong pada jam yang sama dengan sekarang. */
  comparisons: Array<
    DashboardMetrics & { key: "yesterday" | "last_week" | "previous_week" | "previous_month"; from: string; to: string }
  >;
  /** 24 jam, hanya periode "today"; compare_sales = hari yang sama minggu lalu (sehari penuh). */
  hourly: Array<{ hour: number; sales: string; count: number; compare_sales: string }> | null;
  trend: Array<{ date: string; sales: string; count: number; gross_profit: string }>;
  top_items: TopItemRow[];
  payment_methods: PaymentMethodRow[];
  staff: Array<{
    user_id: string;
    name: string;
    sales: string;
    transaction_count: number;
    discount: string;
    refund_count: number;
    refund_amount: string;
    void_count: number;
    void_amount: string;
  }>;
  targets: {
    daily: DashboardTargetProgress | null;
    monthly: DashboardTargetProgress | null;
    day_of_month: number;
    days_in_month: number;
  };
  /** null bila satu outlet dipilih atau hanya ada satu outlet. */
  outlets: {
    rows: Array<DashboardMetrics & { outlet_id: string; name: string }>;
    unassigned_expenses: string;
  } | null;
}

export interface DashboardTargetProgress {
  target: string;
  actual: string;
  /** Jumlah outlet bertarget yang dihitung. */
  outlet_count: number;
}

export interface DashboardTarget {
  outlet_id: string;
  outlet_name: string;
  daily_amount: string | null;
  monthly_amount: string | null;
}

export type DashboardAttentionKind =
  | "shift_stale"
  | "drawer_closed"
  | "cash_difference"
  | "stock_out"
  | "stock_low"
  | "held_orders"
  | "supplier_overdue"
  | "supplier_due"
  | "delivery_late"
  | "kasbon_overdue"
  | "kasbon_due"
  | "booking_late"
  | "booking_pending"
  | "booking_unpaid"
  | "commission_unpaid"
  | "preorder_late"
  | "preorder_soon";

export interface DashboardAttentionItem {
  kind: DashboardAttentionKind;
  severity: "high" | "medium" | "low";
  count: number;
  amount: string | null;
  detail: string | null;
  outlet_id: string | null;
}

// GET /dashboard/attention
export interface DashboardAttention {
  items: DashboardAttentionItem[];
  drawers: Array<{
    outlet_id: string;
    outlet_name: string;
    open: {
      opened_at: string;
      opened_by: string | null;
      expected_balance: string;
      sales_total: string;
      sale_count: number;
      /** Dibuka sebelum hari ini. */
      stale: boolean;
    } | null;
    last_closed: { closed_at: string; closed_by: string | null; difference: string | null } | null;
  }>;
}

/** Data yang disentuh sebuah baris audit: nama yang bisa dibaca + halaman tujuannya. */
export interface AuditSubject {
  label: string;
  href: string | null;
  /** Nominal transaksi (void/batal) — string desimal. */
  amount?: string;
}

// GET /dashboard/activity (pemilik & admin)
export interface DashboardActivity {
  items: Array<{
    id: string;
    action: string;
    created_at: string;
    user: { id: string; name: string } | null;
    subject: AuditSubject | null;
    old_value: Record<string, unknown> | null;
    new_value: Record<string, unknown> | null;
  }>;
  next_before: string | null;
}

// GET /tenant/audit-logs (pemilik & admin)
export interface AuditLogEntry {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
  /** null = dilakukan dari server (mis. reset password lewat CLI). */
  user: { id: string; name: string; role: UserRole } | null;
  subject: AuditSubject | null;
}

export interface AuditLogPage {
  rows: AuditLogEntry[];
  total: number;
  page: number;
  page_size: number;
  /** Pelaku yang punya aktivitas pada rentang & jenis ini. */
  actors: Array<{ id: string; name: string }>;
}

// POST /catalog/items/import (manajemen)
export interface ImportItemRow {
  /** Nomor baris di file, untuk pesan galat. */
  line: number;
  name: string;
  category?: string;
  unit?: string;
  sku?: string;
  barcode?: string;
  /** String desimal rupiah. */
  price: string;
  cost?: string;
  type?: "product" | "service" | "ingredient";
  /** Stok awal di outlet terpilih (string desimal). */
  stock?: string;
  reorder_level?: string;
}

export type ImportRowStatus = "create" | "skip" | "error";

export interface ImportItemsResult {
  rows: Array<{ line: number; name: string; status: ImportRowStatus; errors: string[]; warnings: string[] }>;
  create: number;
  skip: number;
  error: number;
  new_categories: string[];
  new_units: string[];
  /** 0 pada pratinjau. */
  imported: number;
}

// ─── Pesanan (pre-order) — catering, kue, pesanan jauh hari dengan DP ───

export type PreorderStage = "pending" | "in_progress" | "ready";
export type PreorderType = "delivery" | "takeaway";
export type PreorderListStatus = "active" | "completed" | "cancelled";

/** Baris GET /preorders. */
export interface PreorderSummary {
  id: string;
  transaction_number: string;
  /** open = aktif, completed/refunded/partially_refunded = selesai, void = batal. */
  status: string;
  preorder_stage: PreorderStage | null;
  scheduled_at: string;
  order_type: PreorderType;
  delivery_address: string | null;
  delivery_fee: string;
  subtotal: string;
  total: string;
  notes: string | null;
  created_at: string;
  completed_at: string | null;
  void_reason: string | null;
  customer: { id: string; name: string; phone: string | null } | null;
  items: Array<{
    id: string;
    item_name_snapshot: string;
    variant_name_snapshot: string | null;
    quantity: string;
    notes: string | null;
    modifiers: Array<{ modifier_name_snapshot: string }>;
    item: { unit: SaleUnit | null } | null;
  }>;
  deposit_total: string;
  /** Sisa tagihan (0 untuk yang sudah selesai/batal). */
  amount_due: string;
}

/** GET /preorders/:id — bentuknya juga cocok sebagai OpenBillTransaction untuk pelunasan. */
export interface PreorderDetail {
  id: string;
  transaction_number: string;
  status: string;
  preorder_stage: PreorderStage | null;
  scheduled_at: string;
  order_type: PreorderType;
  delivery_address: string | null;
  delivery_fee: string;
  dining_table_id: string | null;
  guest_count: number | null;
  subtotal: string;
  discount_total: string;
  tax_total: string;
  service_charge_total: string;
  rounding_adjustment: string;
  total: string;
  amount_paid: string;
  change_due: string;
  notes: string | null;
  void_reason: string | null;
  created_at: string;
  completed_at: string | null;
  items: Array<
    Omit<TransactionItemDetail, "modifiers"> & {
      variant_id: string | null;
      modifiers: Array<{ modifier_id: string | null; modifier_name_snapshot: string }>;
    }
  >;
  taxes: Array<{ id: string; tax_name_snapshot: string | null; rate_snapshot: string | null; amount: string }>;
  discounts: Array<{ id: string; discount_name_snapshot: string | null; amount_applied: string }>;
  payments: Array<
    PaymentDetail & {
      paid_at: string;
      fee_amount: string;
      receiver: { id: string; name: string } | null;
    }
  >;
  customer: { id: string; name: string; phone: string | null; address: string | null; loyalty_points: number } | null;
  cashier: { id: string; name: string } | null;
  outlet: { id: string; name: string; address: string | null; phone: string | null };
  refund_transactions: Array<{ id: string; transaction_number: string; total: string; created_at: string }>;
  deposit_total: string;
  amount_due: string;
}

/** GET /preorders/needs — kebutuhan produksi untuk rentang tanggal antar. */
export interface PreorderNeeds {
  from: string;
  to: string;
  orders: Array<{
    id: string;
    transaction_number: string;
    scheduled_at: string;
    scheduled_date: string;
    preorder_stage: PreorderStage | null;
    customer: { name: string } | null;
  }>;
  menu: Array<{ item_id: string; variant_id: string | null; name: string; quantity: string }>;
  materials: Array<{
    item_id: string;
    variant_id: string | null;
    inventory_id: string | null;
    name: string;
    variant_name: string | null;
    item_type: string | null;
    unit: SaleUnit | null;
    required: string;
    on_hand: string;
    shortage: string;
    unit_cost: string;
  }>;
}

// ── Faktur / invoice ─────────────────────────────────────────────────────
export type InvoiceStatus = "unpaid" | "partial" | "paid" | "cancelled";
export type InvoiceListFilter = "unpaid" | "overdue" | "paid" | "cancelled";

/** Baris GET /invoices. */
export interface InvoiceListRow {
  id: string;
  invoice_number: string;
  bill_to_name: string;
  customer_id: string | null;
  issue_date: string;
  due_date: string | null;
  cancelled_at: string | null;
  transaction_count: number;
  total: string;
  amount_due: string;
  status: InvoiceStatus;
  is_overdue: boolean;
}

export interface InvoicePage {
  rows: InvoiceListRow[];
  total: number;
  page: number;
  page_size: number;
  counts: { all: number; unpaid: number; overdue: number; paid: number; cancelled: number };
}

/** GET /invoices/eligible-transactions — penjualan selesai yang belum difakturkan. */
export interface EligibleInvoiceTransaction {
  id: string;
  transaction_number: string;
  created_at: string;
  completed_at: string | null;
  total: string;
  notes: string | null;
  customer: { id: string; name: string | null; address: string | null } | null;
  outlet: { id: string; name: string };
  item_count: number;
  item_names: string[];
  amount_due: string;
}

export interface InvoiceSectionItem {
  id: string;
  item_name_snapshot: string;
  variant_name_snapshot: string | null;
  quantity: string;
  unit_price: string;
  line_discount: string;
  subtotal: string;
  notes: string | null;
  modifiers: Array<{ modifier_name_snapshot: string; price_adjustment_snapshot: string }>;
  item: { unit: { symbol: string } | null } | null;
}

export interface InvoiceSection {
  id: string;
  label: string | null;
  sort_order: number;
  amount_paid: string;
  amount_due: string;
  transaction: {
    id: string;
    transaction_number: string;
    status: TransactionStatus;
    created_at: string;
    completed_at: string | null;
    subtotal: string;
    discount_total: string;
    tax_total: string;
    service_charge_total: string;
    rounding_adjustment: string;
    delivery_fee: string;
    total: string;
    notes: string | null;
    items: InvoiceSectionItem[];
    taxes: Array<{ tax_name_snapshot: string | null; rate_snapshot: string | null; amount: string }>;
  };
}

/** GET /invoices/:id. */
export interface InvoiceDetail {
  id: string;
  invoice_number: string;
  outlet_id: string;
  customer_id: string | null;
  bill_to_name: string;
  bill_to_address: string | null;
  issue_date: string;
  due_date: string | null;
  notes: string | null;
  created_at: string;
  cancelled_at: string | null;
  cancel_reason: string | null;
  status: InvoiceStatus;
  is_overdue: boolean;
  customer: { id: string; name: string | null; phone: string | null; email: string | null; address: string | null } | null;
  outlet: { id: string; name: string; address: string | null; phone: string | null };
  creator: { id: string; name: string };
  canceller: { id: string; name: string } | null;
  sections: InvoiceSection[];
  totals: {
    subtotal: string;
    discount_total: string;
    tax_total: string;
    service_charge_total: string;
    delivery_fee: string;
    rounding_adjustment: string;
    total: string;
    amount_paid: string;
    amount_due: string;
  };
}
