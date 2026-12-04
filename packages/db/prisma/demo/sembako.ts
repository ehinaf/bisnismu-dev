import type { BusinessSpec, ItemSpec } from "./types";

// Merek sengaja generik — data contoh, bukan katalog produk asli.
type Stock = Record<string, [number, number]>;
const item = (
  key: string, sku: number, name: string, category: string, unit: string, price: number, cost: number,
  stock: Stock, supplier: string, extra: Partial<ItemSpec> = {},
): ItemSpec => ({
  key, sku: `SMB-${String(sku).padStart(3, "0")}`, barcode: `2003000000${String(sku).padStart(3, "0")}`,
  name, category, unit, price, cost, stock, supplier, ...extra,
});

const items: ItemSpec[] = [
  // ── Beras ──
  item("beras_curah", 1, "Beras Medium Curah", "beras", "kg", 13500, 11700, { pasar: [450, 90], perum: [180, 40] }, "beras", {
    description: "Dijual kiloan, bisa setengah kilo.", tiers: [[null, 25, null, 13000]],
  }),
  item("beras_premium", 2, "Beras Premium Kemasan 5 kg", "beras", "krg", 78000, 68500, { pasar: [70, 15], perum: [30, 8] }, "beras", { tiers: [[null, 5, null, 76000]] }),
  {
    key: "beras_repack", sku: "SMB-003", name: "Beras Medium Repack 5 kg", category: "beras", unit: "krg", price: 68000, cost: 59000,
    description: "Dikemas sendiri dari beras curah.", recipe: [["beras_curah", 5], ["karung", 1]],
  },
  // ── Minyak & gula ──
  item("minyak_2l", 10, "Minyak Goreng Pouch 2 L", "minyak", "pcs", 38000, 33800, { pasar: [90, 20], perum: [40, 10] }, "distributor", { tiers: [[null, 12, null, 37000]] }),
  item("minyak_1l", 11, "Minyak Goreng Pouch 1 L", "minyak", "pcs", 19500, 17000, { pasar: [80, 20], perum: [40, 10] }, "distributor"),
  item("minyak_curah", 12, "Minyak Goreng Curah", "minyak", "ltr", 16000, 14000, { pasar: [120, 25], perum: [40, 10] }, "distributor"),
  item("gula_curah", 13, "Gula Pasir Curah", "minyak", "kg", 17500, 15500, { pasar: [200, 40], perum: [70, 15] }, "distributor", { tiers: [[null, 10, null, 17000]] }),
  {
    key: "gula_repack", sku: "SMB-014", name: "Gula Pasir Repack 1 kg", category: "minyak", unit: "pcs", price: 18500, cost: 15650,
    recipe: [["gula_curah", 1], ["plastik_kilo", 1]],
  },
  item("tepung", 15, "Tepung Terigu Serbaguna 1 kg", "minyak", "pcs", 13000, 11500, { pasar: [60, 15], perum: [25, 6] }, "distributor"),
  // ── Telur & susu ──
  item("telur", 20, "Telur Ayam Ras", "telur", "kg", 29000, 25800, { pasar: [110, 25], perum: [45, 10] }, "peternak", { tiers: [[null, 5, null, 28000]] }),
  item("skm", 21, "Susu Kental Manis Kaleng 370 g", "telur", "pcs", 13500, 11800, { pasar: [48, 12], perum: [24, 6] }, "distributor"),
  // ── Mie & instan ──
  item("mie", 30, "Mie Instan", "instan", "bks", 3300, 2700, {
    "pasar:goreng": [400, 80], "pasar:soto": [280, 60], "pasar:kari": [200, 40],
    "perum:goreng": [160, 40], "perum:soto": [120, 30], "perum:kari": [80, 20],
  }, "distributor", {
    variants: [
      { key: "goreng", name: "Goreng", suffix: "GRG", price: 200, cost: 150 },
      { key: "soto", name: "Rasa Soto", suffix: "STO" },
      { key: "kari", name: "Rasa Kari Ayam", suffix: "KRI" },
    ],
    tiers: [["goreng", 40, null, 3250], ["soto", 40, null, 3050], ["kari", 40, null, 3050]],
  }),
  item("sarden", 31, "Ikan Sarden Kaleng 155 g", "instan", "pcs", 11000, 9200, { pasar: [40, 10], perum: [20, 5] }, "distributor"),
  // ── Bumbu dapur & sayur ──
  item("bawang_merah", 40, "Bawang Merah", "bumbu", "kg", 40000, 34000, { pasar: [35, 8], perum: [12, 3] }, "sayur"),
  item("bawang_putih", 41, "Bawang Putih", "bumbu", "kg", 38000, 32000, { pasar: [30, 6], perum: [10, 3] }, "sayur"),
  item("cabai", 42, "Cabai Rawit Merah", "bumbu", "kg", 70000, 60000, { pasar: [12, 3], perum: [4, 1] }, "sayur", { description: "Harga mengikuti pasar." }),
  item("garam", 43, "Garam Beryodium 250 g", "bumbu", "pcs", 3000, 2200, { pasar: [80, 20], perum: [40, 10] }, "distributor"),
  item("kecap", 44, "Kecap Manis 520 ml", "bumbu", "btl", 23000, 20000, { pasar: [36, 8], perum: [18, 5] }, "distributor"),
  item("penyedap", 45, "Bumbu Penyedap Rasa (renceng)", "bumbu", "rcg", 6000, 4800, { pasar: [60, 15], perum: [30, 8] }, "distributor"),
  // ── Minuman ──
  item("kopi", 50, "Kopi Sachet Susu (renceng isi 10)", "minuman", "rcg", 15000, 13000, { pasar: [60, 15], perum: [30, 8] }, "distributor"),
  item("teh", 51, "Teh Celup isi 25", "minuman", "pcs", 7000, 5800, { pasar: [45, 10], perum: [20, 5] }, "distributor"),
  item("air_botol", 52, "Air Mineral 600 ml", "minuman", "btl", 3500, 2500, { pasar: [240, 48], perum: [120, 24] }, "air", { tiers: [[null, 24, null, 3000]] }),
  item("galon", 53, "Air Mineral Galon 19 L (tukar galon)", "gas", "glon", 21000, 17000, { pasar: [40, 10], perum: [25, 6] }, "air"),
  item("gas", 54, "Gas LPG 3 kg (tukar tabung)", "gas", "tbg", 22000, 18500, { pasar: [60, 15], perum: [30, 8] }, "gas", { description: "Harga eceran tukar tabung kosong." }),
  // ── Kebutuhan rumah ──
  item("sabun_piring", 60, "Sabun Cuci Piring 780 ml", "rumah", "pcs", 15000, 12500, { pasar: [36, 8], perum: [18, 5] }, "distributor"),
  item("deterjen", 61, "Deterjen Bubuk 800 g", "rumah", "pcs", 21000, 18000, { pasar: [40, 10], perum: [20, 5] }, "distributor"),
  item("sabun_mandi", 62, "Sabun Mandi Batang", "rumah", "pcs", 4000, 3100, { pasar: [96, 24], perum: [48, 12] }, "distributor", { tiers: [[null, 12, null, 3700]] }),
  item("pasta_gigi", 63, "Pasta Gigi 190 g", "rumah", "pcs", 14000, 11500, { pasar: [30, 8], perum: [15, 4] }, "distributor"),
  // ── Pulsa & token (tanpa stok) ──
  { key: "pulsa_10", sku: "PLS-001", name: "Pulsa 10.000", category: "layanan", unit: "trx", type: "service", price: 12000, cost: 10300 },
  { key: "pulsa_25", sku: "PLS-002", name: "Pulsa 25.000", category: "layanan", unit: "trx", type: "service", price: 27000, cost: 25200 },
  { key: "token_50", sku: "PLS-003", name: "Token Listrik 50.000", category: "layanan", unit: "trx", type: "service", price: 52500, cost: 50500 },
  { key: "token_100", sku: "PLS-004", name: "Token Listrik 100.000", category: "layanan", unit: "trx", type: "service", price: 102500, cost: 100500 },
  // ── Bahan kemas ──
  { key: "karung", sku: "BHN-001", name: "Karung Beras 5 kg", category: "bahan", unit: "pcs", type: "ingredient", price: 0, cost: 500, stock: { pasar: [200, 40], perum: [60, 15] }, supplier: "kemasan" },
  { key: "plastik_kilo", sku: "BHN-002", name: "Plastik Kiloan 1 kg", category: "bahan", unit: "pcs", type: "ingredient", price: 0, cost: 150, stock: { pasar: [500, 100], perum: [200, 40] }, supplier: "kemasan" },
  // ── Paket ──
  {
    key: "paket", sku: "PKT-001", name: "Paket Sembako Hemat (beras 5 kg, minyak 2 L, gula 1 kg, mie 5, teh)", category: "paket", unit: "pkt",
    type: "bundle", price: 150000, cost: 137000,
    bundle: [["beras_premium", 1], ["minyak_2l", 1], ["gula_curah", 1], ["mie", 5, "soto"], ["teh", 1]],
  },
];

export const sembako: BusinessSpec = {
  name: "Toko Sembako Sumber Rezeki",
  businessType: "grosir",
  email: "toko@sumberrezeki.test",
  phone: "0812-0000-7701",
  address: "Pasar Induk Blok B No. 14, Kec. Cibinong, Kab. Bogor",
  receiptHeader: "Toko Sembako Sumber Rezeki — eceran & grosir",
  receiptFooter: "Barang yang sudah dibeli dapat ditukar 1x24 jam dengan struk. Terima kasih, semoga berkah.",
  seed: 20261203,
  theme: "green",
  features: { bookings: false, commission: false, kasbon: true, loyalty: true },
  kasbonDueDays: 30,
  memberChance: 0.55,
  kasbonChance: 0.2,
  refundEveryDays: 10,
  restockEveryDays: 3,
  refundReasons: ["Kemasan bocor", "Barang kedaluwarsa", "Salah ambil merek/ukuran"],
  loyalty: { pointsPerAmount: 25000, pointValue: 250, minRedeem: 20 },
  taxes: [{ name: "PPN 11% (nonaktif — usaha non-PKP)", rate: 11, active: false }],
  outlets: [
    {
      key: "pasar", name: "Toko Pasar Induk", address: "Pasar Induk Blok B No. 14, Cibinong", phone: "0812-0000-7701", salesPerDay: [28, 42], openingCash: 500000,
      devices: [
        { type: "pos_terminal", name: "Tablet Kasir" },
        { type: "printer", name: "Printer Struk 58mm", config: { paper_width: 58 } },
        { type: "cash_drawer", name: "Laci Kas" },
        { type: "barcode_scanner", name: "Scanner Barcode" },
      ],
    },
    {
      key: "perum", name: "Kios Perumahan Griya Asri", address: "Ruko Griya Asri Blok R-3, Cibinong", phone: "0812-0000-7702", salesPerDay: [14, 22], openingCash: 300000,
      devices: [
        { type: "pos_terminal", name: "HP Kasir" },
        { type: "printer", name: "Printer Bluetooth 58mm", config: { paper_width: 58 } },
      ],
    },
  ],
  users: [
    { key: "owner", name: "Sutrisno Hadi", email: "owner@sumberrezeki.test", phone: "0813-0000-7801", role: "owner", password: "Owner123!", outlets: ["pasar", "perum"] },
    { key: "manager", name: "Endang Sulastri", email: "manager@sumberrezeki.test", phone: "0813-0000-7802", role: "manager", password: "Manager123!", pin: "5300", outlets: ["pasar", "perum"] },
    { key: "kasir1", name: "Rina Agustina", email: "kasir1@sumberrezeki.test", phone: "0813-0000-7803", role: "cashier", password: "Cashier123!", pin: "1111", outlets: ["pasar"], permissions: ["void_transaction"] },
    { key: "kasir2", name: "Yusuf Maulana", email: "kasir2@sumberrezeki.test", phone: "0813-0000-7804", role: "cashier", password: "Cashier123!", pin: "2222", outlets: ["perum"] },
    { key: "gudang", name: "Darto Wiyono", email: "gudang@sumberrezeki.test", phone: "0813-0000-7805", role: "staff", password: "Staff123!", outlets: ["pasar"] },
  ],
  channels: [
    { key: "tunai", name: "Tunai", type: "cash", weight: 72 },
    { key: "qris", name: "QRIS", type: "qris", feePct: "0.3", weight: 19 },
    { key: "transfer", name: "Transfer Bank", type: "bank_transfer", weight: 9, account: { bank: "Bank Contoh", account_number: "0000555566", account_name: "Sumber Rezeki" } },
  ],
  categories: [
    { key: "beras", name: "Beras" },
    { key: "minyak", name: "Minyak, Gula & Tepung" },
    { key: "telur", name: "Telur & Susu" },
    { key: "instan", name: "Mie & Makanan Instan" },
    { key: "bumbu", name: "Bumbu Dapur & Sayur" },
    { key: "minuman", name: "Minuman" },
    { key: "gas", name: "Gas & Air Galon" },
    { key: "rumah", name: "Kebutuhan Rumah" },
    { key: "layanan", name: "Pulsa & Token" },
    { key: "paket", name: "Paket Sembako" },
    { key: "bahan", name: "Bahan Kemas" },
  ],
  units: [
    { key: "kg", name: "Kilogram", symbol: "kg", decimal: true },
    { key: "ltr", name: "Liter", symbol: "ltr", decimal: true },
    { key: "pcs", name: "Pieces", symbol: "pcs" },
    { key: "bks", name: "Bungkus", symbol: "bks" },
    { key: "krg", name: "Karung", symbol: "krg" },
    { key: "rcg", name: "Renceng", symbol: "rcg" },
    { key: "btl", name: "Botol", symbol: "btl" },
    { key: "glon", name: "Galon", symbol: "glon" },
    { key: "tbg", name: "Tabung", symbol: "tbg" },
    { key: "trx", name: "Transaksi", symbol: "trx" },
    { key: "pkt", name: "Paket", symbol: "pkt" },
  ],
  items,
  modifierGroups: [
    {
      name: "Pengantaran", selection: "single", max: 1, items: ["gas", "galon"],
      modifiers: [
        { key: "ambil", name: "Ambil sendiri", price: 0 },
        { key: "antar", name: "Diantar ke rumah", price: 2000 },
      ],
    },
    {
      name: "Kondisi Telur", selection: "single", max: 1, items: ["telur"],
      modifiers: [
        { key: "utuh", name: "Utuh", price: 0 },
        { key: "retak", name: "Retak / kotor (−Rp3.000/kg)", price: -3000 },
      ],
    },
  ],
  outletPrices: [
    { outlet: "perum", item: "mie", variant: "goreng", price: 3700 },
    { outlet: "perum", item: "mie", variant: "soto", price: 3500 },
  ],
  priceChanges: [
    { item: "cabai", daysAgo: 10, oldPrice: 55000 },
    { item: "minyak_2l", daysAgo: 24, oldPrice: 36500 },
  ],
  suppliers: [
    { key: "beras", name: "Penggilingan Padi Sri Makmur", contact: "Pak Karyo", phone: "0815-0000-7901", email: "srimakmur@example.com", address: "Desa Sukamaju, Kab. Karawang" },
    { key: "distributor", name: "CV Distributor Sembako Nusantara", contact: "Ibu Lina", phone: "0815-0000-7902", email: "order@sembakonusantara.test", address: "Jl. Raya Bogor Km 40, Cibinong" },
    { key: "peternak", name: "Peternakan Ayam Petelur Barokah", contact: "Mas Ujang", phone: "0815-0000-7903", email: "barokahfarm@example.com", address: "Kp. Cilebut, Bogor" },
    { key: "sayur", name: "Lapak Sayur Pasar Kemang", contact: "Bang Udin", phone: "0815-0000-7904", email: "lapakudin@example.com", address: "Pasar Kemang Los C" },
    { key: "gas", name: "Pangkalan Gas Elpiji Jaya", contact: "Pak Rohmat", phone: "0815-0000-7905", email: "elpijijaya@example.com", address: "Jl. Tegar Beriman No. 9" },
    { key: "air", name: "Agen Air Minum Sejuk", contact: "Bu Wati", phone: "0815-0000-7906", email: "airsejuk@example.com", address: "Jl. Mayor Oking No. 21" },
    { key: "kemasan", name: "Toko Plastik & Karung Sentosa", contact: "Koh Aming", phone: "0815-0000-7907", email: "sentosa@example.com", address: "Pasar Anyar Blok F" },
  ],
  purchases: [
    { outlet: "pasar", supplier: "distributor", daysAgo: 1, status: "ordered", paidPercent: 0, dueInDays: 14, lines: [["minyak_2l", null, 48, 0, 33800], ["kecap", null, 24, 0, 20000], ["skm", null, 24, 0, 11800]] },
    { outlet: "perum", supplier: "beras", daysAgo: 1, status: "draft", paidPercent: 0, dueInDays: 7, lines: [["beras_premium", null, 20, 0, 68500]] },
    { outlet: "pasar", supplier: "peternak", daysAgo: 0, status: "partially_received", paidPercent: 50, dueInDays: 7, lines: [["telur", null, 60, 30, 25800]] },
    { outlet: "pasar", supplier: "sayur", daysAgo: 19, status: "cancelled", paidPercent: 0, dueInDays: 0, lines: [["cabai", null, 10, 0, 62000]] },
  ],
  transfers: [
    { from: "pasar", to: "perum", daysAgo: 21, status: "received", notes: "Isi stok kios perumahan", lines: [["beras_curah", null, 50], ["mie", "goreng", 40], ["gas", null, 10]] },
    { from: "pasar", to: "perum", daysAgo: 7, status: "received", notes: "Kiriman mingguan", lines: [["minyak_2l", null, 12], ["gula_curah", null, 20], ["telur", null, 10]] },
    { from: "pasar", to: "perum", daysAgo: 0, status: "sent", notes: "Dibawa motor siang ini", lines: [["air_botol", null, 48], ["sabun_mandi", null, 24]] },
  ],
  opnames: [
    { outlet: "pasar", daysAgo: 15, status: "completed", notes: "Opname gudang tengah bulan", differences: [["beras_curah", null, "-3.5"], ["gula_curah", null, "-1.2"], ["mie", "soto", -4], ["telur", null, "-1.5"]] },
    { outlet: "perum", daysAgo: 0, status: "draft", notes: "Opname akhir bulan", differences: [["air_botol", null, -2]] },
  ],
  adjustments: [
    { outlet: "pasar", daysAgo: 12, item: "telur", quantity: "-2.5", type: "waste", reason: "Telur pecah saat bongkar muat" },
    { outlet: "pasar", daysAgo: 8, item: "bawang_merah", quantity: "-1.5", type: "waste", reason: "Bawang busuk" },
    { outlet: "perum", daysAgo: 5, item: "cabai", quantity: "-0.5", type: "waste", reason: "Cabai layu" },
    { outlet: "pasar", daysAgo: 3, item: "tepung", quantity: -2, type: "waste", reason: "Kemasan sobek, kena tikus" },
  ],
  customers: [
    { name: "Bu Sumiati (Warung Nasi)", phone: "0857-0001-1001", address: "Gang Mawar No. 3", creditLimit: 1500000, notes: "Kulakan beras & minyak tiap pagi, bayar mingguan" },
    { name: "Bu Yanti", phone: "0857-0001-1002", address: "Griya Asri Blok C-12", creditLimit: 300000, birthday: "1985-08-17" },
    { name: "Pak Darmaji", phone: "0857-0001-1003", address: "RT 03/RW 05 Kp. Pabuaran", creditLimit: 250000, notes: "Kasbon dibayar tiap gajian tanggal 1" },
    { name: "Mbak Nurul", phone: "0857-0001-1004", address: "Kontrakan Bu Haji, Pintu 4", creditLimit: 150000 },
    { name: "Warung Kopi Bang Jali", phone: "0857-0001-1005", address: "Pangkalan Ojek Pasar", creditLimit: 800000, notes: "Ambil kopi, mie, air mineral grosir" },
    { name: "Bu Ratna", phone: "0857-0001-1006", address: "Griya Asri Blok A-2", email: "ratna@example.com", creditLimit: 400000 },
    { name: "Pak RT Hasan", phone: "0857-0001-1007", address: "Griya Asri Blok B-1", creditLimit: 500000, notes: "Pesan paket sembako untuk santunan" },
    { name: "Mas Andri", phone: "0857-0001-1008", address: "Kos Putra Melati" },
    { name: "Bu Komariah (Katering)", phone: "0857-0001-1009", address: "Jl. Raya Cibinong No. 77", creditLimit: 2000000, notes: "Katering harian, belanja telur & bumbu banyak" },
    { name: "Bu Wulan", phone: "0857-0001-1010", address: "Griya Asri Blok D-7", birthday: "1990-02-11", creditLimit: 200000 },
    { name: "Pak Joko", phone: "0857-0001-1011", address: "Kp. Pabuaran RT 01", creditLimit: 200000 },
    { name: "Mbak Siska", phone: "0857-0001-1012", address: "Griya Asri Blok E-5" },
    { name: "Bu Iyah", phone: "0857-0001-1013", address: "Belakang masjid Al-Ikhlas", creditLimit: 300000, notes: "Sering titip belanja diantar" },
    { name: "Pak Slamet (Pedagang Gorengan)", phone: "0857-0001-1014", address: "Depan SD Negeri 2", creditLimit: 600000, notes: "Minyak curah & tepung tiap 2 hari" },
    { name: "Bu Lilis", phone: "0857-0001-1015", address: "Griya Asri Blok C-1", creditLimit: 250000 },
    { name: "Mas Dodi", phone: "0857-0001-1016", address: "Kontrakan Hijau No. 2" },
    { name: "Bu Aisyah", phone: "0857-0001-1017", address: "Griya Asri Blok F-9", birthday: "1978-12-25", creditLimit: 350000 },
    { name: "Warung Bu Tini", phone: "0857-0001-1018", address: "Kp. Cikaret RT 04", creditLimit: 1000000, notes: "Reseller kecil, kulakan mie & minyak" },
    { name: "Pak Herman", phone: "0857-0001-1019", address: "Griya Asri Blok G-4", creditLimit: 200000 },
    { name: "Bu Neneng", phone: "0857-0001-1020", address: "Gang Kenari No. 8", creditLimit: 150000 },
    { name: "Mbak Dewi", phone: "0857-0001-1021", address: "Kos Putri Anggrek" },
    { name: "Pak Ujang (Tukang Bangunan)", phone: "0857-0001-1022", address: "Bedeng proyek Griya Asri 2", creditLimit: 150000 },
  ],
  discounts: [
    { name: "Promo Gajian: Potongan Rp5.000 Min. Rp150.000", type: "fixed_amount", value: 5000, scope: "min_purchase", minAmount: 150000, startDaysAgo: 40, active: true },
    { name: "Minggu Hemat Kebutuhan Rumah 5%", type: "percentage", value: 5, scope: "category", categories: ["rumah"], daysOfWeek: [0], startDaysAgo: 35, active: true },
    { name: "Diskon Paket Sembako Rp5.000", type: "fixed_amount", value: 5000, scope: "specific_items", items: ["paket"], startDaysAgo: 20, active: true },
    { name: "Promo Hari Raya 10%", type: "percentage", value: 10, scope: "all_items", startDaysAgo: 250, endDaysAgo: 240, active: false },
  ],
  vouchers: [
    { code: "BERKAH5K", type: "fixed_amount", value: 5000, minPurchase: 75000, usageLimit: 150, perCustomer: 3, startDaysAgo: 40, endInDays: 30, active: true },
    { code: "TETANGGA10", type: "percentage", value: 10, minPurchase: 100000, maxDiscount: 10000, usageLimit: 60, perCustomer: 1, startDaysAgo: 30, endInDays: 45, active: true },
    { code: "RAMADHAN15", type: "percentage", value: 15, minPurchase: 100000, maxDiscount: 20000, usageLimit: 100, perCustomer: 1, startDaysAgo: 280, endInDays: -240, active: false },
  ],
  expenseCategories: ["Sewa Kios", "Gaji Karyawan", "Listrik", "Air", "Retribusi Pasar", "Bensin & Ongkos Angkut", "Plastik & Perlengkapan", "Perbaikan"],
  expenses: [
    { outlet: "pasar", category: "Sewa Kios", amount: 2000000, description: "Sewa kios pasar bulan ini", daysAgo: 28 },
    { outlet: "perum", category: "Sewa Kios", amount: 1500000, description: "Sewa ruko kecil bulan ini", daysAgo: 28 },
    { outlet: "pasar", category: "Gaji Karyawan", amount: 4200000, description: "Gaji kasir & bagian gudang", daysAgo: 29 },
    { outlet: "perum", category: "Gaji Karyawan", amount: 2100000, description: "Gaji kasir kios", daysAgo: 29 },
    { outlet: "pasar", category: "Listrik", amount: 480000, description: "Token listrik toko", daysAgo: 23 },
    { outlet: "perum", category: "Listrik", amount: 300000, description: "Token listrik kios", daysAgo: 22 },
    { outlet: "pasar", category: "Air", amount: 95000, description: "Air bersih kios", daysAgo: 21 },
    { outlet: "pasar", category: "Retribusi Pasar", amount: 150000, description: "Retribusi & kebersihan pasar", daysAgo: 30 },
    { outlet: "pasar", category: "Bensin & Ongkos Angkut", amount: 350000, description: "Ongkos angkut beras dari penggilingan", daysAgo: 25 },
    { outlet: "pasar", category: "Bensin & Ongkos Angkut", amount: 280000, description: "Bensin motor antar pesanan", daysAgo: 14 },
    { outlet: "perum", category: "Bensin & Ongkos Angkut", amount: 120000, description: "Bensin motor antar galon & gas", daysAgo: 9 },
    { outlet: "pasar", category: "Plastik & Perlengkapan", amount: 185000, description: "Timbangan digital baru", daysAgo: 17 },
    { outlet: "pasar", category: "Perbaikan", amount: 250000, description: "Perbaikan rolling door", daysAgo: 6 },
    { outlet: "pasar", category: "Retribusi Pasar", amount: 150000, description: "Retribusi & kebersihan pasar", daysAgo: 0 },
  ],
  drawerExpenses: [
    { reason: "Uang parkir & keamanan pasar", amount: 10000 },
    { reason: "Beli kantong kresek eceran", amount: 25000 },
    { reason: "Ongkos kuli bongkar beras", amount: 50000 },
    { reason: "Bensin motor antar", amount: 20000 },
    { reason: "Iuran sampah", amount: 15000 },
  ],
  carts: [
    { weight: 16, orderType: "retail", lines: [{ item: "mie", variants: ["goreng", "goreng", "soto", "kari"], qty: [1, 5] }, { item: "telur", qty: [0.25, 1], step: 0.25, chance: 0.6, modifiers: [["utuh", "utuh", "utuh", "retak"]] }, { item: "kopi", qty: 1, chance: 0.2 }] },
    { weight: 13, orderType: "retail", lines: [{ item: "beras_curah", qty: [1, 5], step: 0.5 }, { item: "minyak_1l", qty: 1, chance: 0.4 }, { item: "gula_repack", qty: 1, chance: 0.3 }] },
    { weight: 9, orderType: "retail", lines: [{ item: "gas", qty: 1, modifiers: [["ambil", "ambil", "antar"]] }] },
    { weight: 7, orderType: "retail", lines: [{ item: "galon", qty: [1, 2], modifiers: [["ambil", "antar"]] }, { item: "air_botol", qty: [1, 3], chance: 0.2 }] },
    { weight: 8, orderType: "retail", lines: [{ item: "bawang_merah", qty: [0.25, 1], step: 0.25 }, { item: "bawang_putih", qty: [0.25, 0.5], step: 0.25, chance: 0.6 }, { item: "cabai", qty: [0.1, 0.5], step: 0.1, chance: 0.5 }, { item: "garam", qty: 1, chance: 0.2 }, { item: "penyedap", qty: 1, chance: 0.3 }] },
    { weight: 7, orderType: "retail", lines: [{ item: "beras_premium", qty: 1 }, { item: "minyak_2l", qty: 1 }, { item: "gula_repack", qty: [1, 2] }, { item: "telur", qty: [1, 2], step: 0.5 }, { item: "kecap", qty: 1, chance: 0.5 }, { item: "mie", variants: ["goreng", "soto"], qty: [3, 10], chance: 0.6 }, { item: "sabun_mandi", qty: [2, 4], chance: 0.4 }] },
    { weight: 6, orderType: "retail", lines: [{ item: "beras_repack", qty: 1 }, { item: "minyak_curah", qty: [1, 2], step: 0.5, chance: 0.5 }, { item: "tepung", qty: 1, chance: 0.3 }] },
    { weight: 6, orderType: "retail", lines: [{ item: "sabun_piring", qty: 1, chance: 0.7 }, { item: "deterjen", qty: 1 }, { item: "sabun_mandi", qty: [1, 3], chance: 0.6 }, { item: "pasta_gigi", qty: 1, chance: 0.4 }] },
    { weight: 6, orderType: "retail", lines: [{ item: "air_botol", qty: [1, 4] }, { item: "kopi", qty: 1, chance: 0.4 }, { item: "teh", qty: 1, chance: 0.3 }] },
    { weight: 5, orderType: "retail", lines: [{ item: "pulsa_10", qty: 1, chance: 0.5 }, { item: "pulsa_25", qty: 1, chance: 0.4 }, { item: "token_50", qty: 1, chance: 0.4 }, { item: "token_100", qty: 1, chance: 0.2 }] },
    { weight: 4, orderType: "retail", lines: [{ item: "skm", qty: [1, 2] }, { item: "teh", qty: 1, chance: 0.5 }, { item: "sarden", qty: [1, 3], chance: 0.5 }] },
    // Warung & pedagang kulakan (harga grosir).
    { weight: 3, orderType: "retail", lines: [{ item: "mie", variants: ["goreng", "soto"], qty: [40, 80] }, { item: "air_botol", qty: [24, 48], chance: 0.5 }, { item: "kopi", qty: [5, 10], chance: 0.5 }] },
    { weight: 2, orderType: "retail", lines: [{ item: "minyak_2l", qty: [12, 24] }, { item: "gula_curah", qty: [10, 25], chance: 0.6 }, { item: "tepung", qty: [5, 10], chance: 0.5 }] },
    { weight: 2, orderType: "retail", lines: [{ item: "beras_curah", qty: [25, 50], step: 5 }, { item: "telur", qty: [5, 10], step: 0.5, chance: 0.6, modifiers: [["utuh"]] }] },
    { weight: 2, orderType: "retail", lines: [{ item: "paket", qty: [1, 3] }] },
    { weight: 4, orderType: "delivery", lines: [{ item: "gas", qty: 1, modifiers: [["antar"]] }, { item: "galon", qty: 1, chance: 0.6, modifiers: [["antar"]] }, { item: "beras_premium", qty: 1, chance: 0.4 }, { item: "minyak_2l", qty: 1, chance: 0.4 }] },
    // Pesanan antar yang dibayar saat diterima (order terbuka hari ini).
    { weight: 1, orderType: "delivery", openBill: true, lines: [{ item: "beras_premium", qty: [1, 2] }, { item: "minyak_2l", qty: [1, 2] }, { item: "gula_repack", qty: [1, 3] }, { item: "telur", qty: [1, 2], step: 0.5, modifiers: [["utuh"]] }, { item: "mie", variants: ["goreng", "soto"], qty: [5, 10] }] },
    { weight: 1, orderType: "retail", openBill: true, lines: [{ item: "mie", variants: ["goreng", "soto"], qty: [40, 60] }, { item: "minyak_2l", qty: [6, 12] }, { item: "air_botol", qty: [24, 48] }] },
  ],
  bookingNotes: [],
  openBillNotes: [
    "Antar ke Griya Asri Blok C-12 jam 16.00 — bayar di tempat",
    "Pesanan Warung Bu Tini — diambil sore",
    "Titipan Bu Iyah — antar setelah Asar",
  ],
};
