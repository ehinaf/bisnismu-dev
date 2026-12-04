import type { BusinessSpec, ItemSpec } from "./types";

// Merek sengaja generik — data contoh, bukan katalog produk asli.
type Opt = [key: string, name: string, price?: number, cost?: number];
type Variant = NonNullable<ItemSpec["variants"]>[number];

/** Varian warna × ukuran (atau salah satunya), kunci `warna_ukuran`. */
const variantsOf = (colors: Opt[] | null, sizes: Opt[] | null): Variant[] => {
  const cs: Opt[] = colors ?? [["", ""]];
  const ss: Opt[] = sizes ?? [["", ""]];
  return cs.flatMap(([ck, cn, cp = 0, cc = 0]) => ss.map(([sk, sn, sp = 0, sc = 0]) => ({
    key: [ck, sk].filter(Boolean).join("_"),
    name: [cn, sn].filter(Boolean).join(" / "),
    suffix: [ck, sk].filter(Boolean).join("-").toUpperCase().slice(0, 30),
    price: cp + sp,
    cost: cc + sc,
  })));
};

/** Stok sama rata per varian; `[qty, reorder]` per outlet. */
const stockOf = (variants: Variant[], toko: [number, number], mall: [number, number]) =>
  Object.fromEntries(variants.flatMap((v) => [[`toko:${v.key}`, toko], [`mall:${v.key}`, mall]])) as Record<string, [number, number]>;

let sku = 0;
const product = (
  key: string, name: string, category: string, price: number, cost: number, supplier: string,
  colors: Opt[] | null, sizes: Opt[] | null, toko: [number, number], mall: [number, number], extra: Partial<ItemSpec> = {},
): ItemSpec => {
  sku += 1;
  const variants = colors || sizes ? variantsOf(colors, sizes) : undefined;
  return {
    key, sku: `BSN-${String(sku).padStart(3, "0")}`, barcode: `2004000000${String(sku).padStart(3, "0")}`,
    name, category, unit: "pcs", price, cost, supplier,
    ...(variants ? { variants, stock: stockOf(variants, toko, mall) } : { stock: { toko, mall } }),
    ...extra,
  };
};

const SML: Opt[] = [["s", "S"], ["m", "M"], ["l", "L"], ["xl", "XL", 5000, 3000]];
const MLXL: Opt[] = [["m", "M"], ["l", "L"], ["xl", "XL", 5000, 3000]];
const PINGGANG: Opt[] = [["28", "28"], ["30", "30"], ["32", "32"], ["34", "34"], ["36", "36", 10000, 6000]];
const ANAK: Opt[] = [["2th", "2–4 th"], ["5th", "5–7 th"], ["8th", "8–10 th", 5000, 3000]];

const kaos = variantsOf([["hitam", "Hitam"], ["putih", "Putih"], ["navy", "Navy"], ["abu", "Abu Misty"]], SML);
const gamisColors: Opt[] = [["mocca", "Mocca"], ["dusty", "Dusty Pink"], ["hitam", "Hitam"], ["sage", "Sage"]];
const hijabColors: Opt[] = [["hitam", "Hitam"], ["putih", "Putih"], ["mocca", "Mocca"], ["dusty", "Dusty Pink"], ["navy", "Navy"], ["sage", "Sage"]];

const items: ItemSpec[] = [
  // ── Pria ──
  product("kaos", "Kaos Polos Katun Combed 30s", "kaos", 45000, 28000, "konveksi", null, null, [0, 0], [0, 0], {
    variants: kaos, stock: stockOf(kaos, [16, 4], [8, 3]),
    // Harga reseller mulai 12 pcs per varian.
    tiers: kaos.map((v) => [v.key, 12, null, 40000 + Number(v.price ?? 0)] as [string, number, null, number]),
  }),
  product("batik", "Kemeja Batik Pria Lengan Pendek", "kemeja", 135000, 82000, "batik", null, [["m", "M"], ["l", "L"], ["xl", "XL"], ["xxl", "XXL", 10000, 6000]], [8, 2], [5, 2]),
  product("flanel", "Kemeja Flanel Pria", "kemeja", 115000, 70000, "konveksi", [["merah", "Kotak Merah"], ["hijau", "Kotak Hijau"]], MLXL, [6, 2], [4, 1]),
  product("jeans", "Celana Jeans Pria Slim Fit", "celana", 185000, 115000, "konveksi", null, PINGGANG, [6, 2], [4, 1]),
  product("chino", "Celana Chino Pria", "celana", 150000, 92000, "konveksi", [["khaki", "Khaki"], ["hitam", "Hitam"]], PINGGANG.slice(0, 4), [5, 2], [3, 1]),
  // ── Wanita ──
  product("gamis", "Gamis Polos Busui Friendly", "gamis", 175000, 105000, "muslim", gamisColors, MLXL, [6, 2], [4, 1]),
  product("tunik", "Tunik Rayon Motif", "gamis", 95000, 56000, "muslim", [["bunga", "Motif Bunga"], ["daun", "Motif Daun"], ["polka", "Polkadot"]], null, [12, 3], [6, 2]),
  product("blus", "Blus Wanita Lengan Panjang", "atasan", 89000, 52000, "konveksi", [["putih", "Putih"], ["mocca", "Mocca"]], SML, [6, 2], [4, 1]),
  product("rok", "Rok Plisket Premium", "atasan", 79000, 45000, "muslim", [["hitam", "Hitam"], ["navy", "Navy"], ["mocca", "Mocca"], ["maroon", "Maroon"]], null, [12, 3], [6, 2]),
  product("daster", "Daster Rayon Jumbo", "atasan", 45000, 26000, "konveksi", null, null, [40, 10], [20, 5], { tiers: [[null, 6, null, 40000]] }),
  product("piyama", "Piyama Wanita Katun", "atasan", 99000, 58000, "konveksi", null, MLXL, [8, 2], [5, 2]),
  // ── Hijab ──
  product("segi4", "Hijab Segi Empat Voal", "hijab", 35000, 18000, "muslim", hijabColors, null, [24, 6], [12, 4]),
  product("instan", "Hijab Instan Jersey", "hijab", 45000, 25000, "muslim", [["hitam", "Hitam"], ["maroon", "Maroon"], ["navy", "Navy"]], null, [15, 4], [8, 3]),
  // ── Anak ──
  product("kaos_anak", "Kaos Anak Karakter", "anak", 35000, 20000, "konveksi", null, ANAK, [15, 4], [8, 3]),
  product("koko_anak", "Setelan Koko Anak", "anak", 85000, 50000, "muslim", null, ANAK, [8, 2], [5, 2]),
  // ── Dalaman & aksesoris ──
  product("kaos_kaki", "Kaos Kaki Pendek", "dalaman", 10000, 5000, "aksesoris", null, null, [80, 20], [40, 10], { unit: "psg", tiers: [[null, 3, null, 8500]] }),
  product("cd_pria", "Celana Dalam Pria isi 3", "dalaman", 45000, 28000, "konveksi", null, MLXL, [12, 3], [6, 2], { unit: "pak" }),
  product("sabuk", "Ikat Pinggang Kulit Sintetis", "aksesoris", 65000, 35000, "aksesoris", [["hitam", "Hitam"], ["coklat", "Coklat"]], null, [10, 3], [5, 2]),
  product("topi", "Topi Baseball Polos", "aksesoris", 40000, 22000, "aksesoris", [["hitam", "Hitam"], ["navy", "Navy"], ["krem", "Krem"]], null, [10, 3], [5, 2]),
  // ── Jasa jahit (komisi penjahit) ──
  { key: "potong", sku: "JSA-001", name: "Jasa Potong & Jahit Bawah Celana", category: "jasa", unit: "pcs", type: "service", price: 20000, cost: 2000, commission: ["percentage", 50], durationMinutes: 30, unavailableAt: ["mall"] },
  { key: "kecilkan", sku: "JSA-002", name: "Jasa Kecilkan / Permak Baju", category: "jasa", unit: "pcs", type: "service", price: 35000, cost: 4000, commission: ["percentage", 50], durationMinutes: 60, unavailableAt: ["mall"] },
  { key: "bordir", sku: "JSA-003", name: "Bordir Nama / Logo", category: "jasa", unit: "pcs", type: "service", pricing: "open", price: 0, cost: 6000, commission: ["percentage", 40], description: "Harga sesuai jumlah huruf/ukuran logo.", unavailableAt: ["mall"] },
  // ── Bahan kemas ──
  { key: "kantong", sku: "BHN-001", name: "Kantong Plastik Logo", category: "bahan", unit: "pcs", type: "ingredient", price: 0, cost: 350, stock: { toko: [600, 120], mall: [300, 60] }, supplier: "kemasan" },
  { key: "paper_bag", sku: "BHN-002", name: "Paper Bag", category: "bahan", unit: "pcs", type: "ingredient", price: 0, cost: 1800, stock: { toko: [150, 30], mall: [100, 20] }, supplier: "kemasan" },
  { key: "kotak_kado", sku: "BHN-003", name: "Kotak Kado + Pita", category: "bahan", unit: "pcs", type: "ingredient", price: 0, cost: 5500, stock: { toko: [40, 10], mall: [30, 8] }, supplier: "kemasan" },
  // ── Paket ──
  {
    key: "paket_lebaran", sku: "PKT-001", name: "Paket Gamis + Hijab (Mocca, L)", category: "paket", unit: "set", type: "bundle", price: 195000, cost: 123000,
    bundle: [["gamis", 1, "mocca_l"], ["segi4", 1, "mocca"]],
  },
  {
    key: "paket_kaos", sku: "PKT-002", name: "Paket 3 Kaos Polos Hitam (L)", category: "paket", unit: "set", type: "bundle", price: 120000, cost: 84000,
    bundle: [["kaos", 3, "hitam_l"]],
  },
];

const clothing = items.filter((i) => (i.type ?? "product") === "product").map((i) => i.key);
const keys = (item: string) => items.find((i) => i.key === item)!.variants!.map((v) => v.key);

export const pakaian: BusinessSpec = {
  name: "Anggun Busana",
  businessType: "retail",
  email: "halo@anggunbusana.test",
  phone: "0812-0000-8801",
  address: "Jl. Pasar Baru No. 45, Sawah Besar, Jakarta Pusat",
  receiptHeader: "Anggun Busana — busana keluarga & muslim",
  receiptFooter: "Tukar ukuran maks. 3 hari dengan struk & label utuh. Barang diskon tidak dapat dikembalikan.",
  seed: 20261204,
  theme: "pink",
  features: { bookings: false, commission: true, kasbon: true, loyalty: true },
  kasbonDueDays: 14,
  memberChance: 0.5,
  kasbonChance: 0.04,
  refundEveryDays: 3,
  restockEveryDays: 7,
  refundReasons: ["Ukuran tidak pas", "Warna tidak sesuai harapan", "Ada cacat jahitan"],
  loyalty: { pointsPerAmount: 10000, pointValue: 100, minRedeem: 50 },
  taxes: [{ name: "PPN 11% (nonaktif — usaha non-PKP)", rate: 11, active: false }],
  outlets: [
    {
      key: "toko", name: "Toko Utama Pasar Baru", address: "Jl. Pasar Baru No. 45, Jakarta Pusat", phone: "0812-0000-8801", salesPerDay: [12, 20], openingCash: 500000,
      devices: [
        { type: "pos_terminal", name: "PC Kasir" },
        { type: "printer", name: "Printer Struk 80mm", config: { paper_width: 80 } },
        { type: "cash_drawer", name: "Laci Kas" },
        { type: "barcode_scanner", name: "Scanner Label Harga" },
      ],
    },
    {
      key: "mall", name: "Gerai Plaza Senen Lt. 2", address: "Plaza Senen Lt. 2 Blok B-21, Jakarta Pusat", phone: "0812-0000-8802", salesPerDay: [8, 14], openingCash: 300000,
      devices: [
        { type: "pos_terminal", name: "Tablet Kasir" },
        { type: "printer", name: "Printer Bluetooth 58mm", config: { paper_width: 58 } },
        { type: "barcode_scanner", name: "Scanner Bluetooth" },
      ],
    },
  ],
  users: [
    { key: "owner", name: "Fitriani Kusuma", email: "owner@anggunbusana.test", phone: "0813-0000-8901", role: "owner", password: "Owner123!", outlets: ["toko", "mall"] },
    { key: "manager", name: "Lukman Hakim", email: "manager@anggunbusana.test", phone: "0813-0000-8902", role: "manager", password: "Manager123!", pin: "5400", outlets: ["toko", "mall"] },
    { key: "kasir1", name: "Melati Puspita", email: "kasir1@anggunbusana.test", phone: "0813-0000-8903", role: "cashier", password: "Cashier123!", pin: "1111", outlets: ["toko"], permissions: ["void_transaction", "refund_transaction"] },
    { key: "kasir2", name: "Salsabila Putri", email: "kasir2@anggunbusana.test", phone: "0813-0000-8904", role: "cashier", password: "Cashier123!", pin: "2222", outlets: ["mall"], permissions: ["refund_transaction"] },
    { key: "pramuniaga", name: "Nanda Pratiwi", email: "nanda@anggunbusana.test", phone: "0813-0000-8905", role: "staff", password: "Staff123!", outlets: ["toko"] },
    { key: "penjahit", name: "Pak Wagiman (Penjahit)", email: "wagiman@anggunbusana.test", phone: "0813-0000-8906", role: "staff", password: "Staff123!", outlets: ["toko"], technician: true },
  ],
  channels: [
    { key: "tunai", name: "Tunai", type: "cash", weight: 44 },
    { key: "qris", name: "QRIS", type: "qris", feePct: "0.7", weight: 30 },
    { key: "transfer", name: "Transfer Bank", type: "bank_transfer", weight: 12, account: { bank: "Bank Contoh", account_number: "0000777788", account_name: "Anggun Busana" } },
    { key: "debit", name: "Kartu Debit", type: "debit", feePct: "1", weight: 9 },
    { key: "kredit", name: "Kartu Kredit", type: "credit", feePct: "2.2", weight: 5 },
  ],
  categories: [
    { key: "pria", name: "Busana Pria" },
    { key: "kaos", name: "Kaos", parent: "pria" },
    { key: "kemeja", name: "Kemeja", parent: "pria" },
    { key: "celana", name: "Celana", parent: "pria" },
    { key: "wanita", name: "Busana Wanita" },
    { key: "gamis", name: "Gamis & Tunik", parent: "wanita" },
    { key: "atasan", name: "Atasan, Rok & Rumahan", parent: "wanita" },
    { key: "hijab", name: "Hijab", parent: "wanita" },
    { key: "anak", name: "Busana Anak" },
    { key: "dalaman", name: "Pakaian Dalam & Kaus Kaki" },
    { key: "aksesoris", name: "Aksesoris" },
    { key: "jasa", name: "Jasa Jahit" },
    { key: "paket", name: "Paket Hemat" },
    { key: "bahan", name: "Kemasan" },
  ],
  units: [
    { key: "pcs", name: "Pieces", symbol: "pcs" },
    { key: "psg", name: "Pasang", symbol: "psg" },
    { key: "pak", name: "Pak", symbol: "pak" },
    { key: "set", name: "Set", symbol: "set" },
  ],
  items,
  modifierGroups: [
    {
      name: "Kemasan", selection: "single", max: 1, items: clothing,
      modifiers: [
        { key: "plastik", name: "Kantong plastik", price: 0, ingredient: ["kantong", 1] },
        { key: "paperbag", name: "Paper bag", price: 3000, ingredient: ["paper_bag", 1] },
        { key: "kado", name: "Bungkus kado", price: 10000, ingredient: ["kotak_kado", 1] },
        { key: "tanpa", name: "Tanpa kantong (bawa tas sendiri)", price: 0 },
      ],
    },
  ],
  outletPrices: [
    { outlet: "mall", item: "batik", variant: "l", price: 145000 },
    { outlet: "mall", item: "batik", variant: "xl", price: 145000 },
    { outlet: "mall", item: "gamis", variant: "mocca_l", price: 185000 },
  ],
  priceChanges: [{ item: "segi4", daysAgo: 15, oldPrice: 32000 }],
  suppliers: [
    { key: "konveksi", name: "Konveksi Maju Bersama", contact: "Bu Hartini", phone: "0815-0000-9001", email: "order@konveksimaju.test", address: "Jl. Industri Kecil No. 12, Bandung" },
    { key: "muslim", name: "CV Busana Muslimah Sejahtera", contact: "Mbak Rahma", phone: "0815-0000-9002", email: "sales@muslimahsejahtera.test", address: "Pusat Grosir Tanah Abang Blok A Lt. 3" },
    { key: "batik", name: "UD Batik Lestari", contact: "Pak Sugiarto", phone: "0815-0000-9003", email: "batiklestari@example.com", address: "Kampung Batik Laweyan, Solo" },
    { key: "aksesoris", name: "Grosir Aksesoris Mangga Dua", contact: "Ko Hendrik", phone: "0815-0000-9004", email: "aksmd@example.com", address: "Mangga Dua Square Lt. 1" },
    { key: "kemasan", name: "Percetakan Kemasan Kreasi", contact: "Mas Bima", phone: "0815-0000-9005", email: "kreasi@example.com", address: "Jl. Gunung Sahari No. 88" },
  ],
  purchases: [
    { outlet: "toko", supplier: "muslim", daysAgo: 2, status: "ordered", paidPercent: 30, dueInDays: 30, lines: [["gamis", "sage_m", 6, 0, 105000], ["gamis", "sage_l", 6, 0, 105000], ["segi4", "sage", 24, 0, 18000]] },
    { outlet: "mall", supplier: "konveksi", daysAgo: 1, status: "draft", paidPercent: 0, dueInDays: 30, lines: [["kaos", "hitam_m", 12, 0, 28000], ["kaos", "hitam_l", 12, 0, 28000]] },
    { outlet: "toko", supplier: "batik", daysAgo: 4, status: "partially_received", paidPercent: 50, dueInDays: 21, lines: [["batik", "l", 12, 8, 82000], ["batik", "xl", 12, 6, 85000]] },
    { outlet: "toko", supplier: "aksesoris", daysAgo: 18, status: "cancelled", paidPercent: 0, dueInDays: 14, lines: [["topi", "krem", 12, 0, 22000]] },
  ],
  transfers: [
    { from: "toko", to: "mall", daysAgo: 20, status: "received", notes: "Isi display gerai", lines: [["gamis", "mocca_m", 2], ["segi4", "hitam", 6], ["kaos", "putih_m", 4]] },
    { from: "mall", to: "toko", daysAgo: 9, status: "received", notes: "Tarik ukuran yang jarang laku di gerai", lines: [["jeans", "36", 2], ["chino", "khaki_34", 1]] },
    { from: "toko", to: "mall", daysAgo: 0, status: "sent", notes: "Kiriman hijab warna baru", lines: [["segi4", "dusty", 4], ["instan", "maroon", 3]] },
  ],
  opnames: [
    { outlet: "toko", daysAgo: 16, status: "completed", notes: "Opname gudang & display", differences: [["kaos", "putih_s", -1], ["kaos_kaki", null, -3], ["segi4", "putih", -1]] },
    { outlet: "mall", daysAgo: 0, status: "draft", notes: "Opname akhir bulan gerai", differences: [["topi", "navy", -1]] },
  ],
  adjustments: [
    { outlet: "toko", daysAgo: 11, item: "blus", variant: "putih_m", quantity: -1, type: "waste", reason: "Noda kuning bekas display" },
    { outlet: "mall", daysAgo: 6, item: "kaos", variant: "putih_l", quantity: -1, type: "waste", reason: "Sobek di jahitan" },
    { outlet: "toko", daysAgo: 4, item: "kaos_kaki", quantity: 5, type: "adjustment", reason: "Temuan stok di gudang atas" },
  ],
  customers: [
    { name: "Ibu Hj. Maryam", phone: "0857-0002-2001", address: "Jl. Kwitang No. 5", birthday: "1972-04-21", notes: "Suka gamis warna kalem ukuran XL" },
    { name: "Mbak Aulia Rahmawati", phone: "0857-0002-2002", address: "Apartemen Mediterania Lt. 9", email: "aulia@example.com", birthday: "1997-09-03" },
    { name: "Pak Rahmat Hidayat", phone: "0857-0002-2003", address: "Jl. Kramat Raya No. 102", notes: "Kemeja batik L, celana pinggang 34" },
    { name: "Olshop Hijab Cantik (Reseller)", phone: "0857-0002-2004", address: "Perum Bekasi Indah Blok K-7", creditLimit: 2500000, notes: "Reseller online, ambil kaos & hijab per lusin" },
    { name: "Ibu Sri Wahyuni", phone: "0857-0002-2005", address: "Jl. Senen Raya No. 33", creditLimit: 500000 },
    { name: "Mas Bagus Saputra", phone: "0857-0002-2006", address: "Kos Kenari, Salemba", birthday: "2000-06-14" },
    { name: "Mbak Nabila Zahra", phone: "0857-0002-2007", address: "Jl. Cempaka Putih Tengah No. 8" },
    { name: "Ibu Endah Lestari", phone: "0857-0002-2008", address: "Jl. Percetakan Negara No. 17", notes: "Belanja baju anak 2 orang (5–7 th & 8–10 th)" },
    { name: "Pak Gunawan", phone: "0857-0002-2009", address: "Jl. Gunung Sahari No. 12" },
    { name: "Mbak Tasya Amelia", phone: "0857-0002-2010", address: "Apartemen Green Pramuka Tower B", email: "tasya@example.com", birthday: "1999-12-05" },
    { name: "Ibu Rohani", phone: "0857-0002-2011", address: "Jl. Kalibaru Timur No. 4", creditLimit: 300000 },
    { name: "Konveksi Seragam Kantor PT Contoh", phone: "0857-0002-2012", address: "Jl. Pecenongan No. 60", creditLimit: 3000000, notes: "Pesan kaos polos + bordir logo, bayar tempo 14 hari" },
    { name: "Mas Rizal Fahmi", phone: "0857-0002-2013", address: "Jl. Pramuka No. 21" },
    { name: "Ibu Dian Purnama", phone: "0857-0002-2014", address: "Jl. Matraman Raya No. 140", birthday: "1983-03-30" },
    { name: "Mbak Putri Ayu", phone: "0857-0002-2015", address: "Kos Putri Melati, Paseban" },
    { name: "Pak Arif Budiman", phone: "0857-0002-2016", address: "Jl. Salemba Raya No. 7", notes: "Sering permak celana" },
    { name: "Ibu Wiwik Sulistyo", phone: "0857-0002-2017", address: "Jl. Kenari II No. 3" },
    { name: "Mbak Zahra Nuraini", phone: "0857-0002-2018", address: "Jl. Kebon Sirih No. 55", birthday: "1995-07-19" },
    { name: "Ibu Hasanah", phone: "0857-0002-2019", address: "Jl. Kartini No. 9", creditLimit: 400000 },
    { name: "Mas Kevin Wijaya", phone: "0857-0002-2020", address: "Jl. Mangga Besar No. 18" },
  ],
  discounts: [
    { name: "Cuci Gudang Flanel 30%", type: "percentage", value: 30, scope: "specific_items", items: ["flanel"], startDaysAgo: 25, active: true },
    { name: "Belanja Min. Rp300.000 Potong Rp25.000", type: "fixed_amount", value: 25000, scope: "min_purchase", minAmount: 300000, startDaysAgo: 40, active: true },
    { name: "Jumat Berkah Hijab 10%", type: "percentage", value: 10, scope: "category", categories: ["hijab"], daysOfWeek: [5], startDaysAgo: 40, active: true },
    { name: "Harbolnas 11.11 Diskon 11%", type: "percentage", value: 11, scope: "all_items", startDaysAgo: 23, endDaysAgo: 23, active: true },
    { name: "Promo Tahun Baru 20%", type: "percentage", value: 20, scope: "all_items", startDaysAgo: 340, endDaysAgo: 330, active: false },
  ],
  vouchers: [
    { code: "ANGGUN10", type: "percentage", value: 10, minPurchase: 150000, maxDiscount: 30000, usageLimit: 100, perCustomer: 2, startDaysAgo: 40, endInDays: 30, active: true },
    { code: "MEMBERBARU", type: "fixed_amount", value: 20000, minPurchase: 200000, usageLimit: 50, perCustomer: 1, startDaysAgo: 45, endInDays: 60, active: true },
    { code: "LEBARAN30", type: "percentage", value: 30, minPurchase: 250000, maxDiscount: 75000, usageLimit: 80, perCustomer: 1, startDaysAgo: 260, endInDays: -230, active: false },
  ],
  expenseCategories: ["Sewa Toko", "Service Charge Mall", "Gaji Karyawan", "Listrik", "Internet", "Iklan & Endorse", "Perlengkapan Display", "Ongkos Kirim"],
  expenses: [
    { outlet: "toko", category: "Sewa Toko", amount: 6000000, description: "Sewa toko bulan ini", daysAgo: 28 },
    { outlet: "mall", category: "Sewa Toko", amount: 4500000, description: "Sewa gerai Plaza bulan ini", daysAgo: 28 },
    { outlet: "mall", category: "Service Charge Mall", amount: 950000, description: "Service charge & listrik bersama", daysAgo: 26 },
    { outlet: "toko", category: "Gaji Karyawan", amount: 9800000, description: "Gaji kasir, pramuniaga, penjahit", daysAgo: 29 },
    { outlet: "mall", category: "Gaji Karyawan", amount: 3900000, description: "Gaji kasir gerai", daysAgo: 29 },
    { outlet: "toko", category: "Listrik", amount: 1450000, description: "Tagihan listrik (lampu display & AC)", daysAgo: 22 },
    { outlet: "toko", category: "Internet", amount: 385000, description: "Internet bulanan", daysAgo: 20 },
    { outlet: "toko", category: "Iklan & Endorse", amount: 1500000, description: "Iklan media sosial koleksi gamis", daysAgo: 24 },
    { outlet: "toko", category: "Iklan & Endorse", amount: 750000, description: "Endorse selebgram lokal", daysAgo: 10 },
    { outlet: "mall", category: "Perlengkapan Display", amount: 680000, description: "Manekin & hanger kayu", daysAgo: 18 },
    { outlet: "toko", category: "Ongkos Kirim", amount: 215000, description: "Ongkir paket pelanggan luar kota", daysAgo: 13 },
    { outlet: "toko", category: "Ongkos Kirim", amount: 180000, description: "Ongkir paket pelanggan luar kota", daysAgo: 5 },
  ],
  drawerExpenses: [
    { reason: "Beli lakban & plastik bening", amount: 30000 },
    { reason: "Uang parkir & keamanan", amount: 15000 },
    { reason: "Beli benang & jarum jahit", amount: 40000 },
    { reason: "Kurir antar paket", amount: 25000 },
    { reason: "Air minum karyawan", amount: 22000 },
  ],
  carts: [
    { weight: 12, orderType: "retail", lines: [{ item: "kaos", variants: keys("kaos"), qty: [1, 3], modifiers: [["plastik", "plastik", "paperbag", "tanpa"]] }, { item: "kaos_kaki", qty: [1, 3], chance: 0.3 }] },
    { weight: 6, orderType: "retail", lines: [{ item: "batik", variants: keys("batik"), qty: 1, modifiers: [["plastik", "paperbag", "kado"]] }, { item: "chino", variants: keys("chino"), qty: 1, chance: 0.3, modifiers: [["plastik"]] }] },
    { weight: 6, orderType: "retail", lines: [{ item: "jeans", variants: keys("jeans"), qty: 1, modifiers: [["plastik", "paperbag"]] }, { item: "potong", qty: 1, chance: 0.5 }, { item: "sabuk", variants: keys("sabuk"), qty: 1, chance: 0.25, modifiers: [["plastik"]] }] },
    { weight: 3, orderType: "retail", lines: [{ item: "flanel", variants: keys("flanel"), qty: [1, 2], modifiers: [["plastik", "paperbag"]] }] },
    { weight: 10, orderType: "retail", lines: [{ item: "gamis", variants: keys("gamis"), qty: 1, modifiers: [["plastik", "paperbag", "paperbag", "kado"]] }, { item: "segi4", variants: keys("segi4"), qty: [1, 2], chance: 0.6, modifiers: [["plastik"]] }] },
    { weight: 10, orderType: "retail", lines: [{ item: "segi4", variants: keys("segi4"), qty: [1, 3], modifiers: [["plastik", "plastik", "tanpa"]] }, { item: "instan", variants: keys("instan"), qty: 1, chance: 0.4, modifiers: [["plastik"]] }] },
    { weight: 7, orderType: "retail", lines: [{ item: "tunik", variants: keys("tunik"), qty: 1, modifiers: [["plastik", "paperbag"]] }, { item: "rok", variants: keys("rok"), qty: 1, chance: 0.6, modifiers: [["plastik"]] }] },
    { weight: 5, orderType: "retail", lines: [{ item: "blus", variants: keys("blus"), qty: 1, modifiers: [["plastik", "paperbag"]] }, { item: "rok", variants: keys("rok"), qty: 1, chance: 0.4, modifiers: [["plastik"]] }] },
    { weight: 6, orderType: "retail", lines: [{ item: "daster", qty: [1, 6], modifiers: [["plastik", "tanpa"]] }, { item: "piyama", variants: keys("piyama"), qty: 1, chance: 0.3, modifiers: [["plastik"]] }] },
    { weight: 6, orderType: "retail", lines: [{ item: "kaos_anak", variants: keys("kaos_anak"), qty: [1, 3], modifiers: [["plastik", "kado"]] }, { item: "koko_anak", variants: keys("koko_anak"), qty: 1, chance: 0.35, modifiers: [["plastik", "paperbag"]] }] },
    { weight: 5, orderType: "retail", lines: [{ item: "kaos_kaki", qty: [2, 6], modifiers: [["plastik", "tanpa"]] }, { item: "cd_pria", variants: keys("cd_pria"), qty: [1, 2], chance: 0.6, modifiers: [["plastik"]] }] },
    { weight: 3, orderType: "retail", lines: [{ item: "topi", variants: keys("topi"), qty: 1, modifiers: [["plastik", "tanpa"]] }, { item: "sabuk", variants: keys("sabuk"), qty: 1, chance: 0.4, modifiers: [["plastik"]] }] },
    { weight: 4, orderType: "service", lines: [{ item: "potong", qty: [1, 2] }, { item: "kecilkan", qty: 1, chance: 0.4 }] },
    { weight: 1, orderType: "service", lines: [{ item: "kaos", variants: ["hitam_m", "hitam_l", "navy_l"], qty: [6, 12], modifiers: [["plastik"]] }, { item: "bordir", qty: 1, openPrice: [15000, 35000], notes: "Bordir logo di dada kiri" }] },
    // Reseller & kirim paket.
    { weight: 2, orderType: "retail", lines: [{ item: "kaos", variants: keys("kaos"), qty: [12, 16], modifiers: [["tanpa"]] }] },
    { weight: 2, orderType: "retail", lines: [{ item: "paket_lebaran", qty: 1 }, { item: "paket_kaos", qty: 1, chance: 0.3 }] },
    { weight: 3, orderType: "delivery", lines: [{ item: "gamis", variants: keys("gamis"), qty: 1, modifiers: [["paperbag"]] }, { item: "segi4", variants: keys("segi4"), qty: [1, 2], chance: 0.5, modifiers: [["plastik"]] }], },
    // Permak yang belum diambil (order terbuka hari ini).
    { weight: 1, orderType: "service", openBill: true, lines: [{ item: "potong", qty: [1, 3] }, { item: "kecilkan", qty: 1, chance: 0.5 }] },
  ],
  bookingNotes: [],
  openBillNotes: [
    "Permak celana — diambil besok sore",
    "Kecilkan gamis 2 cm — bayar saat ambil",
    "Potong celana jeans — titip, pelanggan kembali jam 5",
  ],
};
