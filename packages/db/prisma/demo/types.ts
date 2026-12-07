// Bentuk data toko demo. Nilai uang/kuantitas di spec ditulis sebagai angka bulat
// atau string desimal, lalu SELALU dikonversi ke Prisma.Decimal di engine.

export type Amount = number | string;

export interface ItemSpec {
  key: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  type?: "product" | "service" | "bundle" | "ingredient";
  pricing?: "fixed" | "per_unit" | "per_duration" | "tiered" | "open";
  price: Amount;
  cost: Amount;
  description?: string;
  barcode?: string;
  durationMinutes?: number;
  commission?: ["percentage" | "fixed", Amount];
  /** [bahan, jumlah per 1 unit terjual] — mengaktifkan use_recipe. */
  recipe?: [string, Amount][];
  /** [komponen, jumlah, varian komponen] — untuk item bertipe bundle. */
  bundle?: [string, Amount, string?][];
  variants?: { key: string; name: string; suffix: string; price?: Amount; cost?: Amount }[];
  /** [varian | null, min_qty, max_qty | null, harga] */
  tiers?: [string | null, Amount, Amount | null, Amount][];
  /** Stok awal per outlet: { outlet: [qty, reorder] }; item bervarian: kunci "outlet:varian". */
  stock?: Record<string, [Amount, Amount]>;
  /** Ditandai "stok menipis" di akhir simulasi (reorder level dinaikkan). */
  lowStockAt?: string[];
  unavailableAt?: string[];
  /** Supplier langganan: stok di bawah reorder level dikulak ulang otomatis (PO diterima). */
  supplier?: string;
  /** Jumlah sekali kulak (default 4× reorder level). */
  restockQty?: Amount;
}

export interface CartLineSpec {
  item: string;
  variant?: string;
  /** Pilih acak salah satu varian. */
  variants?: string[];
  qty: [number, number] | number;
  /** Jumlah desimal (kg, m²) dengan kelipatan ini. */
  step?: number;
  modifiers?: string[][];
  openPrice?: [number, number];
  notes?: string;
  /** Peluang baris ini ikut masuk keranjang (default 1). */
  chance?: number;
}

export interface CartSpec {
  weight: number;
  orderType: "retail" | "service" | "delivery" | "takeaway" | "dine_in";
  lines: CartLineSpec[];
  /** Hanya dipakai di outlet ini (default semua outlet). */
  outlets?: string[];
  /** Dipakai untuk order yang masih terbuka hari ini (default: keranjang jasa). */
  openBill?: boolean;
  /** Catatan order terbuka khusus keranjang ini (mis. tiket servis yang cocok dengan isinya). Bila semua keranjang open bill punya catatan, masing-masing dibuka sekali sesuai urutan. */
  openNote?: string;
}

export interface BusinessSpec {
  name: string;
  businessType: string;
  email: string;
  phone: string;
  address: string;
  receiptHeader: string;
  receiptFooter: string;
  seed: number;
  /** Fitur yang aktif di Pengaturan (default semua aktif). */
  features?: { bookings?: boolean; commission?: boolean; kasbon?: boolean; loyalty?: boolean; preorders?: boolean; tables?: boolean };
  /** blue | teal | green | purple | pink | graphite */
  theme?: string;
  kasbonDueDays?: number;
  /** Peluang pelanggan terdaftar ikut transaksi (default 0.65) dan membayar dengan kasbon (default 0.12). */
  memberChance?: number;
  kasbonChance?: number;
  /** Retur barang setiap N hari per outlet (default 7). */
  refundEveryDays?: number;
  refundReasons?: string[];
  /** Kulakan rutin setiap N hari (default 3): barang yang stoknya ≤ 1,5× reorder level. */
  restockEveryDays?: number;
  loyalty: { pointsPerAmount: Amount; pointValue: Amount; minRedeem: number };
  taxes: { name: string; rate: Amount; kind?: "tax" | "service_charge"; active: boolean }[];
  outlets: {
    key: string;
    name: string;
    address: string;
    phone: string;
    devices: { type: "pos_terminal" | "printer" | "cash_drawer" | "barcode_scanner"; name: string; config?: object }[];
    salesPerDay: [number, number];
    openingCash: number;
  }[];
  users: {
    key: string;
    name: string;
    email: string;
    phone: string;
    role: "owner" | "admin" | "manager" | "cashier" | "staff";
    password: string;
    pin?: string;
    outlets: string[];
    permissions?: string[];
    /** Karyawan yang mengerjakan layanan (basis komisi & penanggung jawab booking). */
    technician?: boolean;
  }[];
  channels: { key: string; name: string; type: string; feePct?: Amount; feeFixed?: Amount; account?: object; weight: number }[];
  categories: { key: string; name: string; parent?: string }[];
  units: { key: string; name: string; symbol: string; decimal?: boolean }[];
  items: ItemSpec[];
  modifierGroups: {
    name: string;
    selection: "single" | "multiple";
    required?: boolean;
    min?: number;
    max: number;
    items: string[];
    modifiers: { key: string; name: string; price: Amount; ingredient?: [string, Amount] }[];
  }[];
  outletPrices: { outlet: string; item: string; variant: string; price: Amount }[];
  /** Kenaikan harga di tengah periode (tercatat di audit log). */
  priceChanges: { item: string; daysAgo: number; oldPrice: Amount }[];
  suppliers: { key: string; name: string; contact: string; phone: string; email: string; address: string }[];
  purchases: {
    outlet: string;
    supplier: string;
    daysAgo: number;
    status: "draft" | "ordered" | "partially_received" | "received" | "cancelled";
    paidPercent: number;
    dueInDays: number;
    /** [item, varian | null, dipesan, diterima, harga beli] */
    lines: [string, string | null, Amount, Amount, Amount][];
  }[];
  transfers: {
    from: string;
    to: string;
    daysAgo: number;
    status: "draft" | "sent" | "received" | "cancelled";
    notes: string;
    lines: [string, string | null, Amount][];
  }[];
  opnames: {
    outlet: string;
    daysAgo: number;
    status: "draft" | "completed";
    notes: string;
    /** [item, varian | null, selisih] */
    differences: [string, string | null, Amount][];
  }[];
  adjustments: { outlet: string; daysAgo: number; item: string; variant?: string; quantity: Amount; type: "adjustment" | "waste"; reason: string }[];
  customers: { name: string; phone: string; address: string; email?: string; birthday?: string; creditLimit?: number; notes?: string }[];
  discounts: {
    name: string;
    type: "percentage" | "fixed_amount";
    value: Amount;
    scope: "all_items" | "category" | "specific_items" | "min_purchase";
    categories?: string[];
    items?: string[];
    minAmount?: number;
    daysOfWeek?: number[];
    startDaysAgo: number;
    endDaysAgo?: number;
    active: boolean;
  }[];
  vouchers: {
    code: string;
    type: "percentage" | "fixed_amount";
    value: Amount;
    minPurchase: number;
    maxDiscount?: number;
    usageLimit?: number;
    perCustomer: number;
    startDaysAgo: number;
    endInDays: number;
    active: boolean;
  }[];
  expenseCategories: string[];
  expenses: { outlet: string; category: string; amount: number; description: string; daysAgo: number }[];
  drawerExpenses: { reason: string; amount: number }[];
  carts: CartSpec[];
  bookingNotes: string[];
  openBillNotes: string[];
  /** Meja (dine-in) per outlet — butuh features.tables. Keranjang dine_in duduk di meja yang aktif. */
  tables?: { outlet: string; name: string; area: string; capacity: number; status?: "reserved" | "inactive" }[];
  /** Pesanan (pre-order) berjadwal — butuh features.preorders. */
  preorders?: PreorderSpec;
  /**
   * Faktur A4 untuk pelanggan instansi: kasbon (penjualan selesai) pelanggan ini digabung
   * jadi satu faktur tiap `everyDays` hari, lalu dibayar via transfer. Kasbon pelanggan
   * ini tidak dicicil acak — pelunasannya lewat faktur — dan belanjanya lebih sering kasbon (45%).
   */
  invoices?: InvoiceSpec[];
}

export interface InvoiceSpec {
  /** Nama pelanggan (harus ada di customers). */
  customer: string;
  everyDays: number;
  dueDays: number;
  /** "Faktur kepada" — bawaan nama pelanggan. */
  billTo?: string;
  /** Bawaan alamat pelanggan. */
  address?: string;
  /** Nama unit/ruang untuk judul bagian, mis. "Lab Komputer 1" → "Ganti LCD · Lab Komputer 1". */
  units?: string[];
  notes?: string;
  /** Faktur pertama dibatalkan dengan alasan ini lalu diterbitkan ulang. */
  cancelFirst?: string;
  /** Peluang faktur yang sudah lewat dibayar (bawaan 0.85); sisanya belum / dicicil. */
  payChance?: number;
}

export interface PreorderSpec {
  outlet: string;
  /** Pesanan baru per hari. */
  perDay: [number, number];
  /** Jarak hari dari dipesan sampai diantar/diambil. */
  leadDays: [number, number];
  /** Jam antar/ambil (menit sejak 00:00). */
  minutes: number[];
  /** Ongkir pesanan diantar (dipilih acak). */
  deliveryFees: number[];
  /** Peluang pesanan diambil sendiri (default 0.25). */
  takeawayChance?: number;
  /** Peluang DP saat memesan (default 0.85) dan persentase DP yang mungkin. */
  depositChance?: number;
  depositPercents: number[];
  cancelChance: number;
  cancelReasons: string[];
  /** Peluang sisa tagihan dibayar kasbon oleh pelanggan berlimit kredit (default 0.1). */
  kasbonChance?: number;
  carts: CartSpec[];
  notes: string[];
}
