import type { BusinessSpec, ItemSpec } from "./types";

// Toko komputer + service center. Merek sengaja generik — data contoh, bukan
// katalog produk asli. Outlet "utama" = toko & bengkel servis lengkap;
// "gerai" = gerai di pusat elektronik (jual + servis ringan, servis berat
// dikerjakan di toko utama).

type Stock = Record<string, [number, number]>;

/** Supplier langganan per kategori (kulakan otomatis saat stok menipis). */
const SUPPLIER: Record<string, string> = { laptop: "laptop", sparepart: "part", habis_pakai: "atk" };

const product = (
  key: string, sku: number, name: string, category: string, price: number, cost: number,
  stock: Stock, extra: Partial<ItemSpec> = {},
): ItemSpec => ({
  key, sku: `BRG-${String(sku).padStart(3, "0")}`, barcode: `2003000000${String(sku).padStart(3, "0")}`,
  name, category, unit: "pcs", price, cost, stock, supplier: SUPPLIER[category] ?? "distributor", ...extra,
});

const service = (
  key: string, sku: number, name: string, price: number, cost: number, minutes: number,
  commission: number, extra: Partial<ItemSpec> = {},
): ItemSpec => ({
  key, sku: `SRV-${String(sku).padStart(3, "0")}`, name, category: "servis", unit: "jasa", type: "service",
  price, cost, durationMinutes: minutes, commission: ["percentage", commission], ...extra,
});

/** Servis berat hanya dikerjakan di toko utama. */
const UTAMA_ONLY: Partial<ItemSpec> = { unavailableAt: ["gerai"] };

const items: ItemSpec[] = [
  // ── Jasa servis ──
  service("cek", 1, "Cek Kerusakan / Diagnosa", 50000, 0, 30, 30, {
    description: "Pemeriksaan awal laptop/PC/printer. Biaya dipotong bila servis dilanjutkan di hari yang sama.",
  }),
  service("instal", 2, "Instal Ulang OS + Driver", 150000, 5000, 120, 35, { description: "Sistem operasi, driver lengkap, dan pembaruan." }),
  service("cleaning", 3, "Cleaning Laptop + Ganti Pasta Termal", 175000, 10000, 90, 35, {
    description: "Bongkar, bersihkan kipas & heatsink, ganti pasta termal.",
    recipe: [["pasta", "2"], ["ipa", "0.02"]],
  }),
  service("upgrade", 4, "Jasa Pasang / Upgrade RAM atau SSD", 75000, 0, 45, 40),
  service("clone", 5, "Kloning Data ke SSD Baru", 100000, 0, 90, 35),
  service("ganti_baterai", 6, "Jasa Ganti Baterai Laptop", 50000, 0, 20, 40),
  service("ganti_lcd", 7, "Jasa Ganti LCD Laptop", 150000, 5000, 60, 40, { ...UTAMA_ONLY, recipe: [["ipa", "0.01"]] }),
  service("ganti_keyboard", 8, "Jasa Ganti Keyboard Laptop", 100000, 0, 60, 40, UTAMA_ONLY),
  {
    key: "mobo_repair", sku: "SRV-009", name: "Servis Mesin / Motherboard", category: "servis", unit: "jasa", type: "service",
    pricing: "open", price: 0, cost: 40000, commission: ["percentage", 40], recipe: [["timah", "4"], ["ipa", "0.03"]],
    description: "Mati total, short, ganti IC. Harga disepakati setelah diagnosa.", ...UTAMA_ONLY,
  },
  {
    key: "recovery", sku: "SRV-010", name: "Recovery Data Harddisk / Flashdisk", category: "servis", unit: "jasa", type: "service",
    pricing: "open", price: 0, cost: 0, commission: ["percentage", 35], description: "Harga tergantung kapasitas & tingkat kerusakan.", ...UTAMA_ONLY,
  },
  service("printer_service", 11, "Servis Printer + Reset Counter", 125000, 5000, 60, 35, { ...UTAMA_ONLY, recipe: [["ipa", "0.02"]] }),
  service("rakit", 12, "Jasa Rakit PC + Instal", 200000, 7000, 150, 35, { ...UTAMA_ONLY, recipe: [["pasta", "2"]] }),
  service("jaringan", 13, "Instalasi Jaringan LAN / Wi-Fi (per titik)", 150000, 0, 60, 40, { ...UTAMA_ONLY, unit: "titik" }),
  service("onsite", 14, "Biaya Kunjungan Servis On-site", 75000, 15000, 60, 50, { ...UTAMA_ONLY, description: "Servis di lokasi pelanggan dalam kota." }),

  // ── Laptop ──
  product("laptop_office", 1, "Laptop 14\" Core i3 / SSD 512 GB", "laptop", 6499000, 5850000, { "utama:ram8": [6, 2], "utama:ram16": [4, 1], "gerai:ram8": [4, 2], "gerai:ram16": [2, 1] }, {
    unit: "unit",
    variants: [
      { key: "ram8", name: "RAM 8 GB", suffix: "R8" },
      { key: "ram16", name: "RAM 16 GB", suffix: "R16", price: 700000, cost: 560000 },
    ],
    description: "Garansi resmi 2 tahun. Free tas & mouse.",
  }),
  product("laptop_student", 2, "Laptop 14\" Celeron / 4 GB / SSD 256 GB", "laptop", 3999000, 3550000, { utama: [6, 2], gerai: [5, 2] }, { unit: "unit" }),
  product("laptop_gaming", 3, "Laptop Gaming 15,6\" Ryzen 5 / RTX 3050 / 16 GB", "laptop", 11999000, 10900000, { utama: [3, 1], gerai: [2, 1] }, { unit: "unit", lowStockAt: ["gerai"] }),
  product("monitor_22", 4, "Monitor LED 22\" Full HD", "pc", 1350000, 1120000, { utama: [8, 2], gerai: [5, 2] }, { unit: "unit" }),
  product("monitor_24", 5, "Monitor IPS 24\" 75 Hz", "pc", 1899000, 1600000, { utama: [6, 2], gerai: [3, 1] }, { unit: "unit" }),
  product("printer", 6, "Printer Ink Tank 3-in-1", "pc", 2350000, 2050000, { utama: [5, 2], gerai: [3, 1] }, { unit: "unit" }),

  // ── Komponen ──
  product("ssd", 10, "SSD SATA 2,5\"", "komponen", 399000, 310000, { "utama:256": [18, 5], "utama:512": [14, 4], "utama:1tb": [6, 2], "gerai:256": [10, 4], "gerai:512": [8, 3], "gerai:1tb": [3, 1] }, {
    variants: [
      { key: "256", name: "256 GB", suffix: "256" },
      { key: "512", name: "512 GB", suffix: "512", price: 250000, cost: 190000 },
      { key: "1tb", name: "1 TB", suffix: "1T", price: 650000, cost: 520000 },
    ],
  }),
  product("ssd_nvme", 11, "SSD NVMe M.2", "komponen", 699000, 560000, { "utama:512": [10, 3], "utama:1tb": [5, 2], "gerai:512": [6, 2], "gerai:1tb": [3, 1] }, {
    variants: [
      { key: "512", name: "512 GB", suffix: "512" },
      { key: "1tb", name: "1 TB", suffix: "1T", price: 500000, cost: 400000 },
    ],
  }),
  product("ram_sodimm", 12, "RAM Laptop DDR4 SODIMM 3200", "komponen", 459000, 370000, { "utama:8gb": [16, 4], "utama:16gb": [8, 2], "gerai:8gb": [10, 3], "gerai:16gb": [4, 2] }, {
    variants: [
      { key: "8gb", name: "8 GB", suffix: "8G" },
      { key: "16gb", name: "16 GB", suffix: "16G", price: 400000, cost: 330000 },
    ],
  }),
  product("ram_pc", 13, "RAM PC DDR4 DIMM 8 GB 3200", "komponen", 429000, 345000, { utama: [12, 4] }),
  product("cpu_i3", 14, "Processor Core i3 Gen 12 (box)", "komponen", 1799000, 1560000, { utama: [6, 2] }),
  product("mobo", 15, "Motherboard H610 mATX", "komponen", 1299000, 1090000, { utama: [6, 2] }),
  product("psu", 16, "Power Supply 500 W 80+", "komponen", 549000, 430000, { utama: [8, 2] }),
  product("casing", 17, "Casing PC mATX + 3 Fan", "komponen", 450000, 340000, { utama: [8, 2] }),
  product("hdd_ext", 18, "Harddisk Eksternal 1 TB", "komponen", 899000, 760000, { utama: [8, 2], gerai: [6, 2] }),

  // ── Suku cadang laptop (dipakai servis) ──
  product("lcd_14", 20, "LCD Laptop 14\" HD Slim 30 pin", "sparepart", 950000, 720000, { utama: [6, 2] }, { lowStockAt: ["utama"] }),
  product("keyboard_laptop", 21, "Keyboard Laptop (OEM)", "sparepart", 225000, 150000, { utama: [12, 3] }),
  product("baterai", 22, "Baterai Laptop (OEM)", "sparepart", 450000, 320000, { utama: [10, 3], gerai: [6, 2] }),
  product("charger", 23, "Charger Laptop Universal 65 W", "sparepart", 225000, 150000, { utama: [14, 4], gerai: [10, 3] }),

  // ── Periferal & aksesoris ──
  product("combo", 30, "Keyboard + Mouse Wireless Combo", "periferal", 189000, 128000, { utama: [20, 5], gerai: [16, 4] }, { unit: "set" }),
  product("mouse", 31, "Mouse Wireless", "periferal", 85000, 52000, { utama: [40, 10], gerai: [30, 8] }),
  product("mouse_gaming", 32, "Mouse Gaming RGB", "periferal", 175000, 118000, { utama: [15, 4], gerai: [12, 3] }),
  product("headset", 33, "Headset USB dengan Mic", "periferal", 159000, 102000, { utama: [15, 4], gerai: [12, 3] }),
  product("webcam", 34, "Webcam 1080p", "periferal", 289000, 210000, { utama: [10, 3], gerai: [6, 2] }),
  product("flashdisk", 35, "Flashdisk USB 3.0", "aksesoris", 75000, 49000, { "utama:32gb": [50, 10], "utama:64gb": [35, 8], "gerai:32gb": [40, 10], "gerai:64gb": [25, 6] }, {
    variants: [
      { key: "32gb", name: "32 GB", suffix: "32" },
      { key: "64gb", name: "64 GB", suffix: "64", price: 35000, cost: 25000 },
    ],
    // Harga grosir untuk instansi (min. 10 pcs).
    tiers: [["32gb", 10, null, 65000], ["64gb", 10, null, 98000]],
  }),
  product("tas", 36, "Tas Laptop 14–15,6\"", "aksesoris", 165000, 105000, { utama: [15, 4], gerai: [12, 3] }),
  product("cooling", 37, "Cooling Pad 2 Kipas", "aksesoris", 125000, 80000, { utama: [12, 3], gerai: [10, 3] }),
  product("hdmi", 38, "Kabel HDMI 1,5 m", "aksesoris", 45000, 22000, { utama: [30, 8], gerai: [20, 6] }),
  product("utp", 39, "Kabel LAN UTP Cat6 (per meter)", "aksesoris", 6000, 3200, { utama: [305, 60], gerai: [100, 30] }, { unit: "m", restockQty: 305 }),
  product("rj45", 40, "Konektor RJ45 (isi 10)", "aksesoris", 25000, 14000, { utama: [40, 10], gerai: [20, 6] }, { unit: "pak" }),

  // ── Habis pakai ──
  product("tinta", 50, "Tinta Printer 70 ml", "habis_pakai", 35000, 22000, {
    "utama:hitam": [40, 10], "utama:cyan": [25, 6], "utama:magenta": [25, 6], "utama:kuning": [25, 6],
    "gerai:hitam": [20, 6], "gerai:cyan": [12, 4], "gerai:magenta": [12, 4], "gerai:kuning": [12, 4],
  }, {
    unit: "btl",
    variants: [
      { key: "hitam", name: "Hitam", suffix: "BK" },
      { key: "cyan", name: "Cyan", suffix: "C" },
      { key: "magenta", name: "Magenta", suffix: "M" },
      { key: "kuning", name: "Kuning", suffix: "Y" },
    ],
  }),
  product("kertas", 51, "Kertas HVS A4 70 gsm", "habis_pakai", 52000, 44000, { utama: [60, 15], gerai: [30, 10] }, { unit: "rim", tiers: [[null, 5, null, 49000]] }),

  // ── Lisensi software ──
  product("lisensi_os", 60, "Lisensi Sistem Operasi Home (OEM)", "lisensi", 1650000, 1420000, { utama: [10, 3], gerai: [6, 2] }, { unit: "lisensi" }),
  product("lisensi_office", 61, "Lisensi Aplikasi Perkantoran 1 Tahun", "lisensi", 899000, 760000, { utama: [10, 3], gerai: [6, 2] }, { unit: "lisensi" }),
  product("antivirus", 62, "Antivirus 1 Tahun 1 PC", "lisensi", 199000, 140000, { utama: [20, 5], gerai: [15, 4] }, { unit: "lisensi" }),

  // ── Bahan servis ──
  { key: "pasta", sku: "BHN-001", name: "Pasta Termal", category: "bahan", unit: "g", type: "ingredient", price: 0, cost: 3500, stock: { utama: [150, 30], gerai: [60, 15] }, supplier: "distributor", restockQty: 200 },
  { key: "ipa", sku: "BHN-002", name: "Cairan IPA 99% (pembersih)", category: "bahan", unit: "ltr", type: "ingredient", price: 0, cost: 85000, stock: { utama: [6, 1], gerai: [3, 1] }, supplier: "distributor", restockQty: 5 },
  { key: "timah", sku: "BHN-003", name: "Timah Solder", category: "bahan", unit: "g", type: "ingredient", price: 0, cost: 400, stock: { utama: [500, 100] }, supplier: "part", restockQty: 500 },

  // ── Paket ──
  {
    key: "paket_pc", sku: "PKT-001", name: "Paket PC Office Rakitan (CPU + Mobo + RAM 8 GB + SSD 256 GB + PSU + Casing)", category: "paket", unit: "set", type: "bundle",
    price: 4750000, cost: 4075000, bundle: [["cpu_i3", 1], ["mobo", 1], ["ram_pc", 1], ["ssd", 1, "256"], ["psu", 1], ["casing", 1]],
  },
  {
    key: "paket_upgrade", sku: "PKT-002", name: "Paket Upgrade Laptop (SSD 512 GB + RAM 8 GB)", category: "paket", unit: "set", type: "bundle",
    price: 1050000, cost: 870000, bundle: [["ssd", 1, "512"], ["ram_sodimm", 1, "8gb"]],
  },
  {
    key: "paket_kerja", sku: "PKT-003", name: "Paket Kerja dari Rumah (Combo + Headset + Webcam)", category: "paket", unit: "set", type: "bundle",
    price: 589000, cost: 440000, bundle: [["combo", 1], ["headset", 1], ["webcam", 1]],
  },
];

export const komputer: BusinessSpec = {
  name: "Nusa Komputer & Service Center",
  businessType: "campuran",
  email: "admin@nusakomputer.test",
  phone: "0812-0000-7701",
  address: "Jl. Pahlawan No. 88, Semarang Tengah, Kota Semarang",
  receiptHeader: "Nusa Komputer — laptop, komponen & service center",
  receiptFooter: "Garansi servis 14 hari & garansi toko 7 hari dengan struk. Barang servis yang tidak diambil 3 bulan di luar tanggung jawab kami.",
  seed: 20261207,
  theme: "purple",
  features: { bookings: true, commission: true, kasbon: true, loyalty: true },
  kasbonDueDays: 30,
  kasbonChance: 0.08,
  refundEveryDays: 6,
  refundReasons: ["Mouse dobel klik", "Flashdisk tidak terbaca", "Salah beli kapasitas", "Barang cacat dari pabrik", "Tidak cocok dengan laptop pelanggan"],
  loyalty: { pointsPerAmount: 50000, pointValue: 1000, minRedeem: 20 },
  taxes: [{ name: "PPN 11% (aktifkan bila sudah PKP)", rate: 11, active: false }],
  outlets: [
    {
      key: "utama", name: "Toko & Service Center Pahlawan", address: "Jl. Pahlawan No. 88, Semarang", phone: "0812-0000-7701", salesPerDay: [14, 22], openingCash: 1000000,
      devices: [
        { type: "pos_terminal", name: "PC Kasir Depan" },
        { type: "printer", name: "Printer Nota 80mm", config: { paper_width: 80 } },
        { type: "cash_drawer", name: "Laci Kas" },
        { type: "barcode_scanner", name: "Scanner Barcode" },
        { type: "pos_terminal", name: "Laptop Meja Servis" },
      ],
    },
    {
      key: "gerai", name: "Gerai Plaza Elektronik Lt. 2", address: "Plaza Elektronik Lt. 2 Blok B-17, Semarang", phone: "0812-0000-7702", salesPerDay: [9, 15], openingCash: 500000,
      devices: [
        { type: "pos_terminal", name: "Tablet Kasir" },
        { type: "printer", name: "Printer Bluetooth 58mm", config: { paper_width: 58 } },
        { type: "barcode_scanner", name: "Scanner Barcode" },
      ],
    },
  ],
  users: [
    { key: "owner", name: "Bambang Prasetyo", email: "owner@nusakomputer.test", phone: "0813-0000-7801", role: "owner", password: "Owner123!", outlets: ["utama", "gerai"] },
    { key: "manager", name: "Lestari Wulandari", email: "manager@nusakomputer.test", phone: "0813-0000-7802", role: "manager", password: "Manager123!", pin: "5700", outlets: ["utama", "gerai"] },
    { key: "kasir1", name: "Nadia Putri", email: "kasir1@nusakomputer.test", phone: "0813-0000-7803", role: "cashier", password: "Cashier123!", pin: "1111", outlets: ["utama"], permissions: ["void_transaction", "refund_transaction"] },
    { key: "kasir2", name: "Rizky Fadillah", email: "kasir2@nusakomputer.test", phone: "0813-0000-7804", role: "cashier", password: "Cashier123!", pin: "2222", outlets: ["gerai"] },
    { key: "tek1", name: "Agus Setiawan (Kepala Teknisi)", email: "agus@nusakomputer.test", phone: "0813-0000-7805", role: "staff", password: "Staff123!", outlets: ["utama"], technician: true },
    { key: "tek2", name: "Yoga Pratama", email: "yoga@nusakomputer.test", phone: "0813-0000-7806", role: "staff", password: "Staff123!", outlets: ["utama"], technician: true },
    { key: "tek3", name: "Hana Kartika", email: "hana@nusakomputer.test", phone: "0813-0000-7807", role: "staff", password: "Staff123!", outlets: ["utama"], technician: true },
    { key: "tek4", name: "Dimas Ardiansyah", email: "dimas@nusakomputer.test", phone: "0813-0000-7808", role: "staff", password: "Staff123!", outlets: ["gerai"], technician: true },
  ],
  channels: [
    { key: "tunai", name: "Tunai", type: "cash", weight: 44 },
    { key: "qris", name: "QRIS", type: "qris", feePct: "0.7", weight: 26 },
    { key: "transfer", name: "Transfer Bank", type: "bank_transfer", weight: 16, account: { bank: "Bank Contoh", account_number: "0000555566", account_name: "Nusa Komputer" } },
    { key: "debit", name: "Kartu Debit (EDC)", type: "debit", feePct: "1", weight: 9 },
    { key: "kredit", name: "Kartu Kredit (EDC)", type: "credit", feePct: "2.5", weight: 5 },
  ],
  categories: [
    { key: "servis", name: "Jasa Servis" },
    { key: "paket", name: "Paket Hemat" },
    { key: "laptop", name: "Laptop" },
    { key: "pc", name: "PC, Monitor & Printer" },
    { key: "komponen", name: "Komponen PC" },
    { key: "sparepart", name: "Sparepart Laptop" },
    { key: "periferal", name: "Periferal" },
    { key: "aksesoris", name: "Aksesoris & Kabel" },
    { key: "habis_pakai", name: "Tinta & Kertas" },
    { key: "lisensi", name: "Lisensi Software" },
    { key: "bahan", name: "Bahan Servis" },
  ],
  units: [
    { key: "jasa", name: "Jasa", symbol: "jasa" },
    { key: "titik", name: "Titik", symbol: "titik" },
    { key: "unit", name: "Unit", symbol: "unit" },
    { key: "pcs", name: "Pieces", symbol: "pcs" },
    { key: "set", name: "Set", symbol: "set" },
    { key: "pak", name: "Pak", symbol: "pak" },
    { key: "btl", name: "Botol", symbol: "btl" },
    { key: "rim", name: "Rim", symbol: "rim" },
    { key: "lisensi", name: "Lisensi", symbol: "lisensi" },
    { key: "m", name: "Meter", symbol: "m", decimal: true },
    { key: "g", name: "Gram", symbol: "g", decimal: true },
    { key: "ltr", name: "Liter", symbol: "ltr", decimal: true },
  ],
  items,
  modifierGroups: [
    {
      name: "Tambahan Instal Ulang", selection: "multiple", max: 3, items: ["instal"],
      modifiers: [
        { key: "app_kantor", name: "Instal Aplikasi Perkantoran", price: 50000 },
        { key: "pasang_av", name: "Pasang & Aktivasi Antivirus", price: 25000 },
        { key: "backup", name: "Backup Data Sebelum Instal", price: 75000 },
      ],
    },
    {
      name: "Pasta Termal", selection: "single", required: true, min: 1, max: 1, items: ["cleaning", "rakit"],
      modifiers: [
        { key: "pasta_standar", name: "Pasta Standar", price: 0 },
        { key: "pasta_premium", name: "Pasta Premium (konduktivitas tinggi)", price: 40000, ingredient: ["pasta", "1"] },
      ],
    },
    {
      name: "Waktu Pengerjaan", selection: "single", max: 1, items: ["instal", "cleaning", "ganti_lcd", "ganti_keyboard", "printer_service"],
      modifiers: [
        { key: "reguler", name: "Reguler (2–3 hari)", price: 0 },
        { key: "express", name: "Express (selesai hari ini)", price: 75000 },
      ],
    },
  ],
  outletPrices: [{ outlet: "gerai", item: "ssd", variant: "512", price: 669000 }],
  priceChanges: [
    { item: "ram_sodimm", daysAgo: 20, oldPrice: 429000 },
    { item: "ssd_nvme", daysAgo: 11, oldPrice: 659000 },
  ],
  suppliers: [
    { key: "distributor", name: "PT Mitra Komputindo Distribusi", contact: "Bapak Hartono", phone: "0815-0000-9901", email: "sales@mitrakomputindo.test", address: "Jl. Industri Raya No. 12, Semarang" },
    { key: "laptop", name: "CV Laptop Nusantara Prima", contact: "Ibu Melinda", phone: "0815-0000-9902", email: "order@laptopnusantara.test", address: "Ruko Mangga Dua Blok C-21, Jakarta" },
    { key: "part", name: "Toko Sparepart Laptop Jaya", contact: "Koh Ferry", phone: "0815-0000-9903", email: "partjaya@example.com", address: "Plaza Elektronik Lt. 3 Blok D-02, Semarang" },
    { key: "atk", name: "UD Sumber Kertas & Tinta", contact: "Pak Yusuf", phone: "0815-0000-9904", email: "sumberkertas@example.com", address: "Jl. Gajah Mada No. 45, Semarang" },
  ],
  purchases: [
    { outlet: "utama", supplier: "laptop", daysAgo: 34, status: "received", paidPercent: 100, dueInDays: 30, lines: [["laptop_office", "ram8", 6, 6, 5820000], ["laptop_student", null, 6, 6, 3540000], ["laptop_gaming", null, 2, 2, 10850000]] },
    { outlet: "utama", supplier: "distributor", daysAgo: 28, status: "received", paidPercent: 100, dueInDays: 30, lines: [["ssd", "256", 20, 20, 305000], ["ssd", "512", 12, 12, 495000], ["ram_sodimm", "8gb", 15, 15, 365000], ["mouse", null, 30, 30, 51000]] },
    { outlet: "gerai", supplier: "distributor", daysAgo: 22, status: "received", paidPercent: 100, dueInDays: 30, lines: [["flashdisk", "32gb", 40, 40, 48000], ["combo", null, 12, 12, 126000], ["headset", null, 10, 10, 101000]] },
    { outlet: "utama", supplier: "part", daysAgo: 17, status: "received", paidPercent: 50, dueInDays: 30, lines: [["lcd_14", null, 6, 6, 715000], ["keyboard_laptop", null, 10, 10, 148000], ["baterai", null, 8, 8, 318000]] },
    { outlet: "utama", supplier: "atk", daysAgo: 12, status: "received", paidPercent: 100, dueInDays: 14, lines: [["tinta", "hitam", 40, 40, 21500], ["tinta", "cyan", 20, 20, 21500], ["kertas", null, 50, 50, 43500]] },
    { outlet: "utama", supplier: "laptop", daysAgo: 6, status: "partially_received", paidPercent: 30, dueInDays: 30, lines: [["laptop_office", "ram16", 4, 2, 6380000], ["laptop_gaming", null, 3, 1, 10850000]] },
    { outlet: "gerai", supplier: "distributor", daysAgo: 2, status: "ordered", paidPercent: 0, dueInDays: 30, lines: [["ssd_nvme", "512", 8, 0, 560000], ["hdd_ext", null, 4, 0, 755000]] },
    { outlet: "utama", supplier: "part", daysAgo: 1, status: "draft", paidPercent: 0, dueInDays: 14, lines: [["lcd_14", null, 4, 0, 720000], ["charger", null, 10, 0, 150000]] },
    { outlet: "gerai", supplier: "laptop", daysAgo: 9, status: "cancelled", paidPercent: 0, dueInDays: 30, lines: [["laptop_gaming", null, 2, 0, 10900000]] },
  ],
  transfers: [
    { from: "utama", to: "gerai", daysAgo: 19, status: "received", notes: "Isi ulang stok gerai", lines: [["mouse", null, 10], ["ssd", "256", 4], ["tinta", "hitam", 8], ["pasta", null, 20]] },
    { from: "gerai", to: "utama", daysAgo: 8, status: "received", notes: "Laptop gaming dipindah ke toko utama untuk display", lines: [["laptop_gaming", null, 1]] },
    { from: "utama", to: "gerai", daysAgo: 1, status: "sent", notes: "Dikirim kurir sore, belum diterima", lines: [["charger", null, 4], ["baterai", null, 2]] },
    { from: "utama", to: "gerai", daysAgo: 10, status: "cancelled", notes: "Batal, gerai sudah kulak sendiri", lines: [["flashdisk", "64gb", 10]] },
  ],
  opnames: [
    { outlet: "utama", daysAgo: 14, status: "completed", notes: "Opname aksesoris & bahan servis", differences: [["hdmi", null, -1], ["rj45", null, -2], ["pasta", null, "-6.5"], ["utp", null, "-4.5"]] },
    { outlet: "gerai", daysAgo: 0, status: "draft", notes: "Hitung ulang sebelum tutup bulan", differences: [] },
  ],
  adjustments: [
    { outlet: "utama", daysAgo: 11, item: "monitor_22", quantity: -1, type: "waste", reason: "Panel retak saat bongkar muat (klaim ditolak ekspedisi)" },
    { outlet: "gerai", daysAgo: 5, item: "mouse", quantity: -2, type: "waste", reason: "Unit display rusak" },
    { outlet: "utama", daysAgo: 4, item: "keyboard_laptop", quantity: 1, type: "adjustment", reason: "Ditemukan di rak servis" },
  ],
  customers: [
    { name: "SMK Bina Teknologi (Lab Komputer)", phone: "0858-0000-9101", address: "Jl. Pemuda No. 101, Semarang", email: "tu@smkbinatek.test", creditLimit: 15000000, notes: "Tagihan via faktur bulanan. PIC: Pak Darto (Kepala Lab)" },
    { name: "Kantor Kecamatan Contoh", phone: "0858-0000-9102", address: "Jl. Imam Bonjol No. 4, Semarang", email: "umum@kec-contoh.test", creditLimit: 10000000, notes: "Bayar via transfer setelah SPJ cair" },
    { name: "CV Cahaya Ekspedisi", phone: "0858-0000-9103", address: "Ruko Kaligawe Blok A-3", email: "admin@cahayaekspedisi.test", creditLimit: 8000000, notes: "12 PC kantor, kontrak servis bulanan" },
    { name: "Ibu Rina Susanti", phone: "0858-0000-9104", address: "Perum Graha Candi A-12", creditLimit: 1000000, notes: "Laptop 14\" kerja — sering instal ulang" },
    { name: "Mas Fajar Nugroho (Mahasiswa)", phone: "0858-0000-9105", address: "Kos Tembalang No. 7", birthday: "2003-05-17", notes: "Laptop gaming, upgrade RAM" },
    { name: "Pak Hendra Gunawan", phone: "0858-0000-9106", address: "Jl. Sriwijaya No. 30", notes: "Printer ink tank kantor rumah" },
    { name: "Mbak Sinta Maharani", phone: "0858-0000-9107", address: "Jl. Ngesrep Timur No. 9", birthday: "1997-09-03", notes: "Desainer — butuh SSD besar" },
    { name: "Warnet & Rental PC Andalas", phone: "0858-0000-9108", address: "Jl. Banjarsari No. 21", creditLimit: 5000000, notes: "20 PC rental, beli mouse/headset rutin" },
    { name: "Pak Dedi Kurniawan", phone: "0858-0000-9109", address: "Jl. Majapahit No. 112", notes: "Laptop lama mati total" },
    { name: "Ibu Wulan Sari", phone: "0858-0000-9110", address: "Perum Bukit Sari C-4", email: "wulan@example.com", notes: "Guru — laptop untuk mengajar" },
    { name: "Mas Rendi Saputra", phone: "0858-0000-9111", address: "Jl. Kedungmundu No. 50", notes: "Rakit PC editing" },
    { name: "Klinik Sehat Bersama", phone: "0858-0000-9112", address: "Jl. Veteran No. 8", email: "admin@kliniksehat.test", creditLimit: 6000000, notes: "5 PC pendaftaran + printer, servis on-site" },
    { name: "Pak Yohanes Wibowo", phone: "0858-0000-9113", address: "Jl. Menteri Supeno No. 3", notes: "Recovery data HDD eksternal" },
    { name: "Mbak Ayu Lestari", phone: "0858-0000-9114", address: "Kos Sekaran No. 14", birthday: "2002-12-20", notes: "Mahasiswi — laptop student" },
    { name: "Fotokopi & ATK Berkah", phone: "0858-0000-9115", address: "Jl. Prof. Sudarto No. 77", creditLimit: 3000000, notes: "Beli tinta & kertas tiap minggu" },
    { name: "Pak Surya Atmaja", phone: "0858-0000-9116", address: "Jl. Setiabudi No. 65", notes: "Pasang jaringan Wi-Fi rumah 2 lantai" },
    { name: "Ibu Maria Kristin", phone: "0858-0000-9117", address: "Jl. Dr. Cipto No. 19", notes: "Ganti baterai laptop" },
    { name: "Mas Bagus Hidayat", phone: "0858-0000-9118", address: "Jl. Tlogosari Raya No. 2", notes: "Monitor kedua untuk kerja" },
  ],
  discounts: [
    { name: "Promo Back to School 10% Aksesoris", type: "percentage", value: 10, scope: "category", categories: ["aksesoris", "periferal"], startDaysAgo: 120, endDaysAgo: 95, active: false },
    { name: "Selasa Servis: Cleaning Hemat Rp25.000", type: "fixed_amount", value: 25000, scope: "specific_items", items: ["cleaning"], daysOfWeek: [2], startDaysAgo: 40, active: true },
    { name: "Potongan Rp50.000 Belanja Min. Rp2.000.000", type: "fixed_amount", value: 50000, scope: "min_purchase", minAmount: 2000000, startDaysAgo: 30, active: true },
    { name: "Akhir Pekan: Diskon Tinta 5%", type: "percentage", value: 5, scope: "category", categories: ["habis_pakai"], daysOfWeek: [6, 0], startDaysAgo: 35, active: true },
  ],
  vouchers: [
    { code: "SERVISHEMAT", type: "percentage", value: 10, minPurchase: 150000, maxDiscount: 30000, usageLimit: 100, perCustomer: 2, startDaysAgo: 40, endInDays: 30, active: true },
    { code: "MAHASISWA50", type: "fixed_amount", value: 50000, minPurchase: 500000, usageLimit: 150, perCustomer: 1, startDaysAgo: 45, endInDays: 60, active: true },
    { code: "HARBOLNAS", type: "percentage", value: 12, minPurchase: 1000000, maxDiscount: 150000, usageLimit: 50, perCustomer: 1, startDaysAgo: 400, endInDays: -360, active: false },
  ],
  expenseCategories: ["Sewa Tempat", "Gaji Karyawan", "Listrik", "Internet", "Peralatan Servis", "Ongkos Kirim", "Promosi", "Konsumsi", "Perawatan Toko"],
  expenses: [
    { outlet: "utama", category: "Sewa Tempat", amount: 6000000, description: "Sewa ruko toko & service center", daysAgo: 27 },
    { outlet: "gerai", category: "Sewa Tempat", amount: 4200000, description: "Sewa gerai Plaza Elektronik + service charge", daysAgo: 27 },
    { outlet: "utama", category: "Gaji Karyawan", amount: 14500000, description: "Gaji pokok teknisi & kasir", daysAgo: 28 },
    { outlet: "gerai", category: "Gaji Karyawan", amount: 5600000, description: "Gaji pokok tim gerai", daysAgo: 28 },
    { outlet: "utama", category: "Listrik", amount: 1450000, description: "Tagihan listrik (display & meja servis)", daysAgo: 22 },
    { outlet: "gerai", category: "Listrik", amount: 520000, description: "Listrik gerai (token)", daysAgo: 21 },
    { outlet: "utama", category: "Internet", amount: 450000, description: "Internet dedicated 50 Mbps", daysAgo: 19 },
    { outlet: "utama", category: "Peralatan Servis", amount: 1350000, description: "Solder uap & obeng presisi set", daysAgo: 16 },
    { outlet: "utama", category: "Ongkos Kirim", amount: 185000, description: "Kirim laptop garansi ke distributor", daysAgo: 13 },
    { outlet: "gerai", category: "Promosi", amount: 600000, description: "Iklan media sosial promo SSD", daysAgo: 24 },
    { outlet: "utama", category: "Perawatan Toko", amount: 350000, description: "Servis AC ruang display", daysAgo: 9 },
    { outlet: "utama", category: "Konsumsi", amount: 220000, description: "Air minum & kopi pelanggan menunggu", daysAgo: 6 },
    { outlet: "gerai", category: "Konsumsi", amount: 95000, description: "Air galon", daysAgo: 3 },
  ],
  drawerExpenses: [
    { reason: "Ongkos ojek antar laptop servis", amount: 25000 },
    { reason: "Beli lakban & bubble wrap", amount: 32000 },
    { reason: "Makan siang teknisi lembur", amount: 75000 },
    { reason: "Parkir & kebersihan", amount: 20000 },
    { reason: "Beli baterai CMOS eceran", amount: 18000 },
  ],
  carts: [
    // ── Servis ──
    { weight: 12, orderType: "service", lines: [{ item: "instal", qty: 1, modifiers: [["", "app_kantor"], ["", "", "pasang_av"], ["", "", "", "backup"], ["reguler", "reguler", "express"]] }, { item: "lisensi_os", qty: 1, chance: 0.25 }, { item: "antivirus", qty: 1, chance: 0.2 }] },
    { weight: 10, orderType: "service", lines: [{ item: "cleaning", qty: 1, modifiers: [["pasta_standar", "pasta_standar", "pasta_premium"], ["reguler", "reguler", "express"]] }] },
    { weight: 7, orderType: "service", lines: [{ item: "cek", qty: 1 }] },
    { weight: 7, orderType: "service", lines: [{ item: "upgrade", qty: 1 }, { item: "ssd", variants: ["256", "512", "512", "1tb"], qty: 1 }, { item: "clone", qty: 1, chance: 0.6 }] },
    { weight: 5, orderType: "service", lines: [{ item: "upgrade", qty: 1 }, { item: "ram_sodimm", variants: ["8gb", "8gb", "16gb"], qty: 1 }] },
    { weight: 3, orderType: "service", lines: [{ item: "paket_upgrade", qty: 1 }, { item: "upgrade", qty: 1 }, { item: "clone", qty: 1 }] },
    { weight: 4, orderType: "service", lines: [{ item: "ganti_baterai", qty: 1 }, { item: "baterai", qty: 1 }] },
    { weight: 3, orderType: "service", outlets: ["utama"], lines: [{ item: "ganti_lcd", qty: 1, modifiers: [["reguler", "express"]] }, { item: "lcd_14", qty: 1 }] },
    { weight: 3, orderType: "service", outlets: ["utama"], lines: [{ item: "ganti_keyboard", qty: 1 }, { item: "keyboard_laptop", qty: 1 }] },
    { weight: 3, orderType: "service", outlets: ["utama"], lines: [{ item: "mobo_repair", qty: 1, openPrice: [250000, 900000], notes: "Mati total, short di jalur power" }] },
    { weight: 2, orderType: "service", outlets: ["utama"], lines: [{ item: "recovery", qty: 1, openPrice: [300000, 1500000] }, { item: "hdd_ext", qty: 1, chance: 0.4 }] },
    { weight: 4, orderType: "service", outlets: ["utama"], lines: [{ item: "printer_service", qty: 1, modifiers: [["reguler", "reguler", "express"]] }, { item: "tinta", variants: ["hitam", "cyan", "magenta", "kuning"], qty: [1, 4], chance: 0.6 }] },
    { weight: 2, orderType: "service", outlets: ["utama"], lines: [{ item: "paket_pc", qty: 1 }, { item: "rakit", qty: 1, modifiers: [["pasta_standar", "pasta_premium"]] }, { item: "monitor_22", qty: 1, chance: 0.5 }, { item: "combo", qty: 1, chance: 0.6 }] },
    { weight: 2, orderType: "service", outlets: ["utama"], lines: [{ item: "jaringan", qty: [1, 4] }, { item: "utp", qty: [10, 40] }, { item: "rj45", qty: 1 }, { item: "onsite", qty: 1, chance: 0.7 }] },
    { weight: 2, orderType: "service", outlets: ["utama"], lines: [{ item: "onsite", qty: 1 }, { item: "cleaning", qty: [1, 3], modifiers: [["pasta_standar"]] }, { item: "instal", qty: 1, chance: 0.4, modifiers: [["reguler"]] }] },
    // ── Jual barang ──
    { weight: 2, orderType: "retail", lines: [{ item: "laptop_office", variants: ["ram8", "ram8", "ram16"], qty: 1 }, { item: "tas", qty: 1, chance: 0.4 }, { item: "lisensi_office", qty: 1, chance: 0.3 }] },
    { weight: 2, orderType: "retail", lines: [{ item: "laptop_student", qty: 1 }, { item: "mouse", qty: 1, chance: 0.6 }, { item: "antivirus", qty: 1, chance: 0.3 }] },
    { weight: 1, orderType: "retail", lines: [{ item: "laptop_gaming", qty: 1 }, { item: "mouse_gaming", qty: 1, chance: 0.6 }, { item: "cooling", qty: 1, chance: 0.5 }] },
    { weight: 2, orderType: "retail", lines: [{ item: "monitor_22", qty: 1 }, { item: "hdmi", qty: 1, chance: 0.6 }] },
    { weight: 1, orderType: "retail", lines: [{ item: "monitor_24", qty: 1 }, { item: "hdmi", qty: 1, chance: 0.6 }] },
    { weight: 1, orderType: "retail", lines: [{ item: "printer", qty: 1 }, { item: "kertas", qty: [1, 2] }] },
    { weight: 8, orderType: "retail", lines: [{ item: "mouse", qty: 1 }, { item: "flashdisk", variants: ["32gb", "64gb"], qty: 1, chance: 0.3 }] },
    { weight: 4, orderType: "retail", lines: [{ item: "combo", qty: 1 }, { item: "headset", qty: 1, chance: 0.3 }] },
    { weight: 3, orderType: "retail", lines: [{ item: "paket_kerja", qty: 1 }] },
    { weight: 6, orderType: "retail", lines: [{ item: "flashdisk", variants: ["32gb", "64gb"], qty: [1, 2] }] },
    { weight: 2, orderType: "retail", lines: [{ item: "flashdisk", variants: ["32gb", "64gb"], qty: [10, 25] }] },
    { weight: 7, orderType: "retail", lines: [{ item: "tinta", variants: ["hitam", "hitam", "cyan", "magenta", "kuning"], qty: [1, 4] }, { item: "kertas", qty: [1, 5], chance: 0.5 }] },
    { weight: 3, orderType: "retail", lines: [{ item: "kertas", qty: [5, 10] }] },
    { weight: 4, orderType: "retail", lines: [{ item: "charger", qty: 1 }] },
    { weight: 3, orderType: "retail", lines: [{ item: "ssd", variants: ["256", "512"], qty: 1 }] },
    { weight: 2, orderType: "retail", lines: [{ item: "ssd_nvme", variants: ["512", "1tb"], qty: 1 }] },
    { weight: 2, orderType: "retail", lines: [{ item: "hdd_ext", qty: 1 }] },
    { weight: 3, orderType: "retail", lines: [{ item: "hdmi", qty: 1 }, { item: "utp", qty: [3, 15], chance: 0.5 }, { item: "rj45", qty: 1, chance: 0.4 }] },
    { weight: 3, orderType: "retail", lines: [{ item: "mouse_gaming", qty: 1 }, { item: "headset", qty: 1, chance: 0.4 }] },
    { weight: 2, orderType: "retail", lines: [{ item: "webcam", qty: 1 }] },
    { weight: 2, orderType: "retail", lines: [{ item: "cooling", qty: 1 }, { item: "tas", qty: 1, chance: 0.3 }] },
    { weight: 2, orderType: "retail", lines: [{ item: "antivirus", qty: 1 }] },
    { weight: 1, orderType: "retail", lines: [{ item: "lisensi_os", qty: 1 }, { item: "instal", qty: 1, modifiers: [["app_kantor"], ["reguler"]] }] },
    // ── Servis yang masih dikerjakan (laptop ditinggal) — hanya di toko utama, catatan = tiket servis ──
    { weight: 1, orderType: "service", outlets: ["utama"], openBill: true, openNote: "SRV-2412 · Laptop 14\" layar bergaris · LCD sudah dipesan, menunggu kiriman", lines: [{ item: "ganti_lcd", qty: 1, modifiers: [["reguler"]] }, { item: "lcd_14", qty: 1 }] },
    { weight: 1, orderType: "service", outlets: ["utama"], openBill: true, openNote: "SRV-2413 · Laptop mati total · short jalur power, sedang dikerjakan", lines: [{ item: "cek", qty: 1 }, { item: "mobo_repair", qty: 1, openPrice: [350000, 850000] }] },
    { weight: 1, orderType: "service", outlets: ["utama"], openBill: true, openNote: "SRV-2414 · Laptop kantor · backup data, instal ulang + upgrade SSD 512 GB", lines: [{ item: "instal", qty: 1, modifiers: [["app_kantor"], ["backup"], ["reguler"]] }, { item: "upgrade", qty: 1 }, { item: "ssd", variant: "512", qty: 1 }] },
    { weight: 1, orderType: "service", outlets: ["utama"], openBill: true, openNote: "SRV-2415 · Printer ink tank kantor · selesai, menunggu diambil", lines: [{ item: "printer_service", qty: 1, modifiers: [["reguler"]] }, { item: "tinta", variant: "hitam", qty: 2 }] },
    { weight: 1, orderType: "service", outlets: ["utama"], openBill: true, openNote: "SRV-2416 · Laptop gaming panas & mati sendiri · cleaning + pasta premium", lines: [{ item: "cleaning", qty: 1, modifiers: [["pasta_premium"], ["express"]] }, { item: "cooling", qty: 1 }] },
    { weight: 1, orderType: "service", outlets: ["utama"], openBill: true, openNote: "SRV-2417 · Laptop keyboard kena tumpahan kopi · ganti keyboard", lines: [{ item: "ganti_keyboard", qty: 1, modifiers: [["reguler"]] }, { item: "keyboard_laptop", qty: 1 }, { item: "cleaning", qty: 1, modifiers: [["pasta_standar"], ["reguler"]] }] },
  ],
  bookingNotes: [
    "Datang sesuai janji, perangkat dibawa sendiri",
    "Minta dikabari via WhatsApp bila sudah selesai",
    "Pelanggan instansi — minta nota untuk SPJ",
    "Sering restart / mati sendiri, sekalian dicek",
    "Datang setelah jam kantor (±16.30)",
    "Bawa charger & tas laptop",
    "Data penting, tolong backup dulu sebelum dikerjakan",
  ],
  // Order terbuka memakai openNote di tiap keranjang di atas.
  openBillNotes: [],
  // Faktur A4 instansi: kasbon digabung per periode, dibayar transfer (sebagian belum jatuh tempo).
  invoices: [
    {
      customer: "SMK Bina Teknologi (Lab Komputer)", everyDays: 14, dueDays: 14,
      billTo: "SMK Bina Teknologi — Bendahara Sekolah", units: ["Lab Komputer 1", "Lab Komputer 2", "Ruang TU", "Ruang Guru"],
      notes: "Mohon transfer ke BCA 123-456-7890 a.n. Nusa Komputer. Cantumkan nomor faktur pada berita transfer.",
    },
    {
      customer: "Kantor Kecamatan Contoh", everyDays: 15, dueDays: 21, payChance: 0.7,
      billTo: "Kantor Kecamatan Contoh — Subbag Umum & Kepegawaian",
      units: ["Seksi Pemerintahan", "Seksi Kesra", "Ruang Camat", "Pelayanan Terpadu"],
      notes: "Pembayaran mengikuti pencairan SPJ. Transfer ke BCA 123-456-7890 a.n. Nusa Komputer.",
      cancelFirst: "Salah nama penerima — diterbitkan ulang ke bagian Umum & Kepegawaian",
    },
    {
      customer: "CV Cahaya Ekspedisi", everyDays: 14, dueDays: 7, units: ["Kantor Admin", "Gudang", "Ruang Direktur"],
      notes: "Kontrak servis bulanan. Transfer ke BCA 123-456-7890 a.n. Nusa Komputer.",
    },
    { customer: "Klinik Sehat Bersama", everyDays: 14, dueDays: 14, units: ["Pendaftaran", "Apotek", "Ruang Dokter"] },
    { customer: "Warnet & Rental PC Andalas", everyDays: 10, dueDays: 7 },
    { customer: "Fotokopi & ATK Berkah", everyDays: 7, dueDays: 7 },
  ],
};
