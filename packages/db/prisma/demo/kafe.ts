import type { BusinessSpec, CartLineSpec, ItemSpec } from "./types";

// Kafe dua outlet: kedai utama dengan meja (dine-in, open bill per meja) dan kios
// takeaway di kampus. Minuman & makanan dibuat dari bahan (resep); pastry dan biji
// kopi kemasan dibeli jadi. Merek sengaja generik — data contoh.
type Recipe = [string, number][];
type Stock = Record<string, [number, number]>;
const menu = (key: string, sku: string, name: string, category: string, unit: string, price: number, cost: number, recipe: Recipe, extra: Partial<ItemSpec> = {}): ItemSpec => ({
  key, sku, name, category, unit, price, cost, recipe, ...extra,
});
const product = (key: string, sku: string, name: string, category: string, unit: string, price: number, cost: number, stock: Stock, supplier: string, restockQty: number, extra: Partial<ItemSpec> = {}): ItemSpec => ({
  key, sku, name, category, unit, price, cost, stock, supplier, restockQty, ...extra,
});
const bahan = (key: string, sku: number, name: string, unit: string, cost: number, stock: Stock, supplier: string, restockQty: number): ItemSpec => ({
  key, sku: `BHN-${String(sku).padStart(3, "0")}`, name, category: "bahan", unit, type: "ingredient", price: 0, cost, stock, supplier, restockQty,
});
const FOOD_ONLY_DAGO = { unavailableAt: ["kampus"] };

const items: ItemSpec[] = [
  // ── Kopi ──
  menu("espresso", "KOP-001", "Espresso", "kopi", "gls", 18000, 3400, [["biji_kopi", 0.018]]),
  menu("americano", "KOP-002", "Americano", "kopi", "gls", 22000, 3600, [["biji_kopi", 0.018]]),
  menu("latte", "KOP-003", "Cafe Latte", "kopi", "gls", 28000, 6600, [["biji_kopi", 0.018], ["susu", 0.18]]),
  menu("cappuccino", "KOP-004", "Cappuccino", "kopi", "gls", 28000, 6000, [["biji_kopi", 0.018], ["susu", 0.15]]),
  menu("flat_white", "KOP-005", "Flat White", "kopi", "gls", 30000, 6200, [["biji_kopi", 0.02], ["susu", 0.14]]),
  menu("kopi_aren", "KOP-006", "Es Kopi Susu Gula Aren", "kopi", "gls", 22000, 6100, [["biji_kopi", 0.018], ["susu", 0.12], ["gula_aren", 0.025]],
    { description: "Menu andalan: espresso, susu segar, gula aren cair." }),
  menu("caramel", "KOP-007", "Caramel Macchiato", "kopi", "gls", 32000, 8000, [["biji_kopi", 0.018], ["susu", 0.16], ["sirup_karamel", 0.02]]),
  menu("v60", "KOP-008", "Manual Brew V60 (Single Origin)", "kopi", "gls", 30000, 5200, [["biji_kopi", 0.016]],
    { description: "Biji single origin pilihan barista, seduh manual." }),
  // ── Non-kopi ──
  menu("matcha_latte", "NKP-001", "Matcha Latte", "nonkopi", "gls", 30000, 8100, [["matcha", 0.012], ["susu", 0.18], ["gula", 0.015]]),
  menu("coklat", "NKP-002", "Signature Chocolate", "nonkopi", "gls", 28000, 6700, [["bubuk_coklat", 0.03], ["susu", 0.18], ["gula", 0.01]]),
  menu("lemon_tea", "NKP-003", "Lemon Tea", "nonkopi", "gls", 18000, 2300, [["teh", 0.005], ["lemon", 0.04], ["gula", 0.02]]),
  menu("lychee_tea", "NKP-004", "Lychee Tea", "nonkopi", "gls", 22000, 2600, [["teh", 0.005], ["sirup_leci", 0.03], ["gula", 0.01]]),
  product("air_mineral", "NKP-005", "Air Mineral 600 ml", "nonkopi", "btl", 8000, 3000, { dago: [96, 24], kampus: [72, 24] }, "sembako", 96),
  // ── Makanan ──
  menu("nasi_goreng", "MKN-001", "Nasi Goreng Kampung", "makanan", "por", 32000, 8400,
    [["nasi", 0.2], ["telur", 0.06], ["ayam", 0.05], ["minyak", 0.02], ["bumbu", 0.02]], FOOD_ONLY_DAGO),
  menu("katsu", "MKN-002", "Chicken Katsu Rice Bowl", "makanan", "por", 38000, 12300,
    [["nasi", 0.2], ["ayam", 0.15], ["tepung", 0.04], ["telur", 0.03], ["minyak", 0.05]], FOOD_ONLY_DAGO),
  menu("aglio", "MKN-003", "Spaghetti Aglio Olio Ayam", "makanan", "por", 36000, 8700,
    [["pasta", 0.12], ["ayam", 0.05], ["minyak", 0.03], ["bumbu", 0.02]], FOOD_ONLY_DAGO),
  menu("mie_goreng", "MKN-004", "Mie Goreng Telur", "makanan", "por", 26000, 5300, [["mie", 1], ["telur", 0.06], ["minyak", 0.02]], FOOD_ONLY_DAGO),
  menu("sandwich", "MKN-005", "Club Sandwich", "makanan", "por", 30000, 9400, [["roti", 3], ["keju", 1], ["telur", 0.06], ["ayam", 0.05]], FOOD_ONLY_DAGO),
  // ── Camilan ──
  menu("fries", "CML-001", "French Fries", "camilan", "por", 22000, 6300, [["kentang", 0.2], ["minyak", 0.04]], FOOD_ONLY_DAGO),
  menu("roti_bakar", "CML-002", "Roti Bakar Coklat Keju", "camilan", "por", 22000, 6000, [["roti", 3], ["keju", 1], ["bubuk_coklat", 0.01]]),
  menu("pisang_goreng", "CML-003", "Pisang Goreng Madu", "camilan", "por", 20000, 5800, [["pisang", 0.25], ["tepung", 0.05], ["minyak", 0.04]], FOOD_ONLY_DAGO),
  // ── Pastry & dessert (dibeli jadi dari bakery) ──
  product("croissant", "PST-001", "Butter Croissant", "pastry", "pcs", 22000, 11000, { dago: [36, 10], kampus: [24, 8] }, "bakery", 36),
  product("brownies", "PST-002", "Fudge Brownies", "pastry", "pcs", 18000, 8000, { dago: [30, 8], kampus: [20, 6] }, "bakery", 30),
  product("cheesecake", "PST-003", "Burnt Cheesecake (slice)", "pastry", "ptg", 32000, 14000, { dago: [24, 6], kampus: [10, 3] }, "bakery", 24),
  product("donat", "PST-004", "Donat Gula Halus", "pastry", "pcs", 10000, 4000, { dago: [40, 12], kampus: [40, 12] }, "bakery", 40),
  // ── Biji kopi & merchandise ──
  product("biji_house", "RTL-001", "Biji Kopi House Blend 250 g", "retail", "pck", 75000, 52000, { dago: [30, 8], kampus: [10, 4] }, "roastery", 24,
    { description: "Arabika–robusta, cocok untuk kopi susu. Bisa digiling sesuai alat seduh." }),
  product("biji_gayo", "RTL-002", "Biji Kopi Arabika Gayo 250 g", "retail", "pck", 98000, 70000, { dago: [20, 6], kampus: [6, 2] }, "roastery", 16),
  product("drip_bag", "RTL-003", "Drip Bag Coffee isi 5", "retail", "box", 45000, 28000, { dago: [30, 8], kampus: [12, 4] }, "roastery", 24),
  product("tumbler", "RTL-004", "Tumbler Kopi Senja 350 ml", "retail", "pcs", 120000, 72000, { dago: [20, 5], kampus: [6, 2] }, "merch", 20),
  {
    key: "paket_hadiah", sku: "RTL-010", name: "Paket Hadiah: House Blend + Tumbler", category: "retail", unit: "pkt", type: "bundle",
    price: 185000, cost: 124000, bundle: [["biji_house", 1], ["tumbler", 1]], description: "Dikemas kotak kado + kartu ucapan.",
  },
  // ── Bahan baku ──
  bahan("biji_kopi", 1, "Biji Kopi Espresso Blend", "kg", 180000, { dago: [30, 8], kampus: [16, 5] }, "roastery", 25),
  bahan("susu", 2, "Susu Segar UHT", "ltr", 17000, { dago: [80, 25], kampus: [40, 12] }, "dairy", 72),
  bahan("susu_oat", 3, "Susu Oat Barista", "ltr", 48000, { dago: [12, 3], kampus: [6, 2] }, "dairy", 12),
  bahan("whip", 4, "Whipped Cream", "ltr", 70000, { dago: [4, 1], kampus: [3, 1] }, "dairy", 4),
  bahan("gula_aren", 5, "Gula Aren Cair", "kg", 34000, { dago: [10, 3], kampus: [8, 3] }, "bahan", 10),
  bahan("gula", 6, "Gula Cair", "kg", 16500, { dago: [15, 4], kampus: [8, 2] }, "bahan", 15),
  bahan("sirup_karamel", 7, "Sirup Karamel", "ltr", 85000, { dago: [4, 1], kampus: [2, 1] }, "bahan", 4),
  bahan("sirup_vanila", 8, "Sirup Vanila", "ltr", 82000, { dago: [3, 1], kampus: [2, 1] }, "bahan", 3),
  bahan("sirup_leci", 9, "Sirup Leci", "ltr", 60000, { dago: [4, 1], kampus: [3, 1] }, "bahan", 4),
  bahan("matcha", 10, "Bubuk Matcha", "kg", 380000, { dago: [3, 1], kampus: [2, 0.5] }, "roastery", 2),
  bahan("bubuk_coklat", 11, "Bubuk Coklat Premium", "kg", 115000, { dago: [6, 2], kampus: [3, 1] }, "bahan", 5),
  bahan("teh", 12, "Teh Hitam Seduh", "kg", 95000, { dago: [3, 1], kampus: [2, 0.5] }, "roastery", 2),
  bahan("lemon", 13, "Lemon Segar", "kg", 38000, { dago: [6, 2], kampus: [4, 1] }, "pasar", 6),
  bahan("es_batu", 14, "Es Batu Kristal", "kg", 3000, { dago: [160, 50], kampus: [120, 40] }, "es", 200),
  bahan("cup", 15, "Cup Plastik + Tutup 16 oz", "pcs", 900, { dago: [600, 150], kampus: [800, 250] }, "kemasan", 1000),
  bahan("nasi", 16, "Beras", "kg", 14000, { dago: [40, 12] }, "pasar", 40),
  bahan("ayam", 17, "Ayam Fillet", "kg", 48000, { dago: [20, 6] }, "pasar", 20),
  bahan("telur", 18, "Telur Ayam", "kg", 28000, { dago: [15, 4] }, "pasar", 15),
  bahan("mie", 19, "Mie Telur", "bks", 3200, { dago: [60, 15] }, "sembako", 60),
  bahan("pasta", 20, "Spaghetti", "kg", 30000, { dago: [8, 2] }, "sembako", 8),
  bahan("roti", 21, "Roti Tawar (lembar)", "lbr", 1000, { dago: [240, 60], kampus: [120, 40] }, "bakery", 240),
  bahan("keju", 22, "Keju Slice", "pcs", 1800, { dago: [120, 30], kampus: [60, 20] }, "sembako", 120),
  bahan("kentang", 23, "Kentang Beku Shoestring", "kg", 30000, { dago: [25, 8] }, "sembako", 25),
  bahan("minyak", 24, "Minyak Goreng", "ltr", 17000, { dago: [25, 8] }, "sembako", 20),
  bahan("bumbu", 25, "Bumbu Dasar Racik", "kg", 38000, { dago: [6, 2] }, "pasar", 6),
  bahan("pisang", 26, "Pisang Kepok", "kg", 16000, { dago: [12, 4] }, "pasar", 12),
  bahan("tepung", 27, "Tepung Bumbu & Panir", "kg", 14000, { dago: [12, 4] }, "sembako", 10),
];

// Pilihan minuman: suhu, ukuran, susu, tambahan, penyajian (cup hanya untuk dibawa pulang).
const DRINK = (opts: { iced?: number; milk?: boolean; extra?: boolean; takeaway?: boolean; sweet?: boolean }): string[][] => [
  opts.iced === undefined ? [""] : Array.from({ length: 10 }, (_, i) => (i < opts.iced! * 10 ? "dingin" : "panas")),
  ["", "", "", "large"],
  opts.sweet ? ["", "", "less_sugar", "no_sugar"] : [""],
  opts.milk ? ["", "", "", "", "oat"] : [""],
  opts.extra ? ["", "", "", "shot", "vanila", "whip"] : [""],
  opts.takeaway ? ["bawa"] : [""],
];
const drink = (item: string, qty: CartLineSpec["qty"], opts: Parameters<typeof DRINK>[0], chance?: number): CartLineSpec => ({
  item, qty, modifiers: DRINK(opts), ...(chance !== undefined ? { chance } : {}),
});
const MILK = ["latte", "cappuccino", "flat_white", "kopi_aren", "caramel", "matcha_latte", "coklat"];
const ESPRESSO = ["espresso", "americano", "latte", "cappuccino", "flat_white", "kopi_aren", "caramel"];
const ALL_DRINKS = [...ESPRESSO, "v60", "matcha_latte", "coklat", "lemon_tea", "lychee_tea"];

export const kafe: BusinessSpec = {
  name: "Kopi Senja Coffee & Eatery",
  businessType: "fnb",
  email: "halo@kopisenja.test",
  phone: "0812-0000-9901",
  address: "Jl. Dago Atas No. 88, Coblong, Kota Bandung",
  receiptHeader: "Kopi Senja Coffee & Eatery — ngopi santai sampai senja",
  receiptFooter: "Wi-Fi: KopiSenja / sambilngopi. Kumpulkan poin member untuk minuman gratis. Terima kasih!",
  seed: 20261206,
  theme: "graphite",
  features: { bookings: false, commission: false, kasbon: false, loyalty: true, tables: true },
  memberChance: 0.35,
  refundEveryDays: 9,
  refundReasons: ["Kemasan rusak", "Salah ambil varian"],
  restockEveryDays: 2,
  loyalty: { pointsPerAmount: 10000, pointValue: 100, minRedeem: 100 },
  taxes: [
    { name: "PB1 10%", rate: 10, active: true },
    { name: "Service 5% (nonaktif)", rate: 5, kind: "service_charge", active: false },
  ],
  outlets: [
    {
      key: "dago", name: "Kopi Senja Dago", address: "Jl. Dago Atas No. 88, Bandung", phone: "0812-0000-9901", salesPerDay: [55, 80], openingCash: 500000,
      devices: [
        { type: "pos_terminal", name: "iPad Kasir Depan" },
        { type: "printer", name: "Printer Struk 80mm", config: { paper_width: 80 } },
        { type: "printer", name: "Printer Bar (order minuman)", config: { paper_width: 58 } },
        { type: "cash_drawer", name: "Laci Kas" },
      ],
    },
    {
      key: "kampus", name: "Kopi Senja Kios Kampus", address: "Food Court Kampus, Jl. Ganesa No. 10, Bandung", phone: "0812-0000-9902", salesPerDay: [35, 55], openingCash: 300000,
      devices: [
        { type: "pos_terminal", name: "Tablet Kios" },
        { type: "printer", name: "Printer Bluetooth 58mm", config: { paper_width: 58 } },
      ],
    },
  ],
  users: [
    { key: "owner", name: "Raka Aditya", email: "owner@kopisenja.test", phone: "0813-0000-9901", role: "owner", password: "Owner123!", outlets: ["dago", "kampus"] },
    { key: "manager", name: "Nadia Putri", email: "manager@kopisenja.test", phone: "0813-0000-9902", role: "manager", password: "Manager123!", pin: "5900", outlets: ["dago", "kampus"] },
    { key: "kasir1", name: "Dimas Saputra", email: "kasir1@kopisenja.test", phone: "0813-0000-9903", role: "cashier", password: "Cashier123!", pin: "1111", outlets: ["dago"], permissions: ["void_transaction"] },
    { key: "kasir3", name: "Salsa Amelia", email: "kasir3@kopisenja.test", phone: "0813-0000-9905", role: "cashier", password: "Cashier123!", pin: "3333", outlets: ["dago"] },
    { key: "kasir2", name: "Bagas Wicaksono", email: "kasir2@kopisenja.test", phone: "0813-0000-9904", role: "cashier", password: "Cashier123!", pin: "2222", outlets: ["kampus"] },
    { key: "barista", name: "Yoga Firmansyah", email: "barista@kopisenja.test", phone: "0813-0000-9906", role: "staff", password: "Staff123!", outlets: ["dago"] },
  ],
  channels: [
    { key: "tunai", name: "Tunai", type: "cash", weight: 24 },
    { key: "qris", name: "QRIS", type: "qris", feePct: "0.7", weight: 52 },
    { key: "debit", name: "Kartu Debit (EDC)", type: "debit", feePct: "1", weight: 12 },
    { key: "ewallet", name: "GoPay / OVO", type: "e_wallet", feePct: "1.5", weight: 12 },
  ],
  categories: [
    { key: "kopi", name: "Kopi" },
    { key: "nonkopi", name: "Non-Kopi" },
    { key: "makanan", name: "Makanan" },
    { key: "camilan", name: "Camilan" },
    { key: "pastry", name: "Pastry & Dessert" },
    { key: "retail", name: "Biji Kopi & Merchandise" },
    { key: "bahan", name: "Bahan Baku & Kemasan" },
  ],
  units: [
    { key: "gls", name: "Gelas", symbol: "gls" },
    { key: "por", name: "Porsi", symbol: "porsi" },
    { key: "pcs", name: "Pieces", symbol: "pcs" },
    { key: "ptg", name: "Potong", symbol: "ptg" },
    { key: "btl", name: "Botol", symbol: "btl" },
    { key: "pck", name: "Pack", symbol: "pack" },
    { key: "box", name: "Box", symbol: "box" },
    { key: "pkt", name: "Paket", symbol: "pkt" },
    { key: "kg", name: "Kilogram", symbol: "kg", decimal: true },
    { key: "ltr", name: "Liter", symbol: "ltr", decimal: true },
    { key: "bks", name: "Bungkus", symbol: "bks" },
    { key: "lbr", name: "Lembar", symbol: "lbr" },
  ],
  items,
  modifierGroups: [
    {
      name: "Suhu", selection: "single", max: 1, items: [...ESPRESSO, "matcha_latte", "coklat", "lemon_tea", "lychee_tea"],
      modifiers: [
        { key: "panas", name: "Panas", price: 0 },
        { key: "dingin", name: "Dingin (es)", price: 0, ingredient: ["es_batu", "0.15"] },
      ],
    },
    {
      name: "Ukuran", selection: "single", max: 1, items: ALL_DRINKS,
      modifiers: [
        { key: "regular", name: "Regular", price: 0 },
        { key: "large", name: "Large", price: 6000, ingredient: ["susu", "0.06"] },
      ],
    },
    {
      name: "Tingkat Manis", selection: "single", max: 1, items: ["kopi_aren", "matcha_latte", "coklat", "lemon_tea", "lychee_tea"],
      modifiers: [
        { key: "normal_sugar", name: "Normal", price: 0 },
        { key: "less_sugar", name: "Less sugar", price: 0 },
        { key: "no_sugar", name: "Tanpa gula", price: 0 },
      ],
    },
    {
      name: "Pilihan Susu", selection: "single", max: 1, items: MILK,
      modifiers: [
        { key: "fresh_milk", name: "Susu segar", price: 0 },
        { key: "oat", name: "Ganti oat milk", price: 8000, ingredient: ["susu_oat", "0.15"] },
      ],
    },
    {
      name: "Tambahan", selection: "multiple", max: 3, items: ESPRESSO,
      modifiers: [
        { key: "shot", name: "Extra shot espresso", price: 6000, ingredient: ["biji_kopi", "0.009"] },
        { key: "vanila", name: "Sirup vanila", price: 5000, ingredient: ["sirup_vanila", "0.02"] },
        { key: "whip", name: "Whipped cream", price: 5000, ingredient: ["whip", "0.03"] },
      ],
    },
    {
      name: "Penyajian", selection: "single", max: 1, items: ALL_DRINKS,
      modifiers: [
        { key: "dinein", name: "Minum di sini (gelas)", price: 0 },
        { key: "bawa", name: "Bawa pulang (cup)", price: 0, ingredient: ["cup", "1"] },
      ],
    },
    {
      name: "Tambahan Makanan", selection: "multiple", max: 2, items: ["nasi_goreng", "katsu", "mie_goreng", "aglio"],
      modifiers: [
        { key: "telur_ceplok", name: "+ Telur ceplok", price: 5000, ingredient: ["telur", "0.06"] },
        { key: "extra_nasi", name: "+ Nasi", price: 5000, ingredient: ["nasi", "0.15"] },
        { key: "pedas", name: "Level pedas", price: 0 },
      ],
    },
  ],
  outletPrices: [],
  priceChanges: [
    { item: "kopi_aren", daysAgo: 25, oldPrice: 20000 },
    { item: "croissant", daysAgo: 14, oldPrice: 20000 },
  ],
  suppliers: [
    { key: "roastery", name: "Roastery Biji Nusantara", contact: "Kang Arif", phone: "0815-0000-9801", email: "order@bijinusantara.test", address: "Jl. Cigadung Raya No. 12, Bandung" },
    { key: "dairy", name: "CV Susu Segar Lembang", contact: "Pak Ujang", phone: "0815-0000-9802", email: "susulembang@example.com", address: "Jl. Raya Lembang No. 201" },
    { key: "bahan", name: "Toko Bahan Minuman Sinar", contact: "Ci Lenny", phone: "0815-0000-9803", email: "sinarbahan@example.com", address: "Pasar Baru Lt. 2, Bandung" },
    { key: "bakery", name: "Bakery Roti Hangat", contact: "Teh Rina", phone: "0815-0000-9804", email: "rotihangat@example.com", address: "Jl. Sukajadi No. 45, Bandung" },
    { key: "pasar", name: "Pemasok Pasar Simpang", contact: "Mang Dadang", phone: "0815-0000-9805", email: "pasarsimpang@example.com", address: "Pasar Simpang Dago Los B" },
    { key: "sembako", name: "Grosir Sembako Makmur", contact: "Bu Yeyen", phone: "0815-0000-9806", email: "grosirmakmur@example.com", address: "Jl. Cikutra No. 30, Bandung" },
    { key: "es", name: "Depot Es Kristal Sejuk", contact: "Pak Asep", phone: "0815-0000-9807", email: "eskristal@example.com", address: "Jl. Tubagus Ismail No. 7" },
    { key: "kemasan", name: "Toko Kemasan Plastik Jaya", contact: "Koh Hendra", phone: "0815-0000-9808", email: "kemasanjaya@example.com", address: "Jl. Otista No. 99, Bandung" },
    { key: "merch", name: "Konveksi & Merchandise Kreasi", contact: "Mas Fikri", phone: "0815-0000-9809", email: "kreasimerch@example.com", address: "Jl. Suci No. 21, Bandung" },
  ],
  purchases: [
    { outlet: "dago", supplier: "roastery", daysAgo: 1, status: "ordered", paidPercent: 0, dueInDays: 14, lines: [["biji_kopi", null, 10, 0, 178000], ["biji_gayo", null, 12, 0, 70000]] },
    { outlet: "dago", supplier: "merch", daysAgo: 0, status: "draft", paidPercent: 0, dueInDays: 30, lines: [["tumbler", null, 30, 0, 70000]] },
    { outlet: "kampus", supplier: "dairy", daysAgo: 0, status: "partially_received", paidPercent: 50, dueInDays: 7, lines: [["susu", null, 36, 24, 17000], ["susu_oat", null, 6, 6, 48000]] },
    { outlet: "dago", supplier: "bakery", daysAgo: 20, status: "cancelled", paidPercent: 0, dueInDays: 0, lines: [["cheesecake", null, 12, 0, 14000]] },
  ],
  transfers: [
    { from: "dago", to: "kampus", daysAgo: 18, status: "received", notes: "Tambah stok kios — ramai pekan UTS", lines: [["biji_kopi", null, 5], ["gula_aren", null, 3], ["cup", null, 200]] },
    { from: "dago", to: "kampus", daysAgo: 6, status: "received", notes: "Kirim merchandise untuk event kampus", lines: [["tumbler", null, 6], ["biji_house", null, 6]] },
    { from: "dago", to: "kampus", daysAgo: 0, status: "sent", notes: "Dibawa motor pagi ini", lines: [["susu", null, 12], ["croissant", null, 10]] },
  ],
  opnames: [
    { outlet: "dago", daysAgo: 15, status: "completed", notes: "Opname bar & dapur tengah bulan", differences: [["biji_kopi", null, "-0.4"], ["susu", null, "-2"], ["cup", null, -15]] },
    { outlet: "kampus", daysAgo: 0, status: "draft", notes: "Hitung stok kios akhir bulan", differences: [["cup", null, -10]] },
  ],
  adjustments: [
    { outlet: "dago", daysAgo: 16, item: "susu", quantity: -3, type: "waste", reason: "Susu basi, lewat tanggal" },
    { outlet: "dago", daysAgo: 11, item: "croissant", quantity: -4, type: "waste", reason: "Pastry sisa kemarin, tidak layak jual" },
    { outlet: "kampus", daysAgo: 7, item: "donat", quantity: -6, type: "waste", reason: "Donat sisa akhir hari" },
    { outlet: "dago", daysAgo: 3, item: "biji_kopi", quantity: "-0.25", type: "waste", reason: "Kalibrasi grinder setelah servis" },
  ],
  customers: [
    { name: "Kevin Pratama", phone: "0857-0003-3001", address: "Jl. Dago Pojok No. 5, Bandung", email: "kevin@example.com", birthday: "1998-03-14", notes: "Langganan V60, suka Gayo" },
    { name: "Alya Rahmawati", phone: "0857-0003-3002", address: "Kos Putri Cisitu Blok B", birthday: "2002-07-09", notes: "Mahasiswi, less sugar" },
    { name: "Bima Santoso", phone: "0857-0003-3003", address: "Jl. Tubagus Ismail No. 22", notes: "WFC tiap Selasa & Kamis, meja dekat colokan" },
    { name: "Citra Lestari", phone: "0857-0003-3004", address: "Apartemen Dago Suites T1-1203", email: "citra@example.com", birthday: "1995-11-30" },
    { name: "Dewa Mahendra", phone: "0857-0003-3005", address: "Jl. Ir. H. Juanda No. 150" },
    { name: "Fajar Nugraha", phone: "0857-0003-3006", address: "Kos Putra Taman Sari", notes: "Oat milk" },
    { name: "Gita Anindya", phone: "0857-0003-3007", address: "Jl. Cigadung Raya No. 8", birthday: "1993-01-22", notes: "Sering pesan cheesecake utuh" },
    { name: "Hana Maharani", phone: "0857-0003-3008", address: "Perum Bukit Dago Blok C-4" },
    { name: "Irfan Hakim", phone: "0857-0003-3009", address: "Jl. Sangkuriang No. 33", notes: "Komunitas fotografi, meeting tiap Jumat" },
    { name: "Jessica Tan", phone: "0857-0003-3010", address: "Jl. Riau No. 71", email: "jessica@example.com", birthday: "1997-05-05" },
    { name: "Kiki Amalia", phone: "0857-0003-3011", address: "Kos Putri Ganesa No. 3" },
    { name: "Luthfi Ramadhan", phone: "0857-0003-3012", address: "Jl. Dipatiukur No. 40", notes: "Asisten dosen, pesan kopi untuk lab" },
    { name: "Maya Sari", phone: "0857-0003-3013", address: "Jl. Bukit Pakar Timur No. 9", birthday: "1990-09-17" },
    { name: "Nanda Prasetyo", phone: "0857-0003-3014", address: "Jl. Cisitu Lama No. 12" },
    { name: "Olivia Wijaya", phone: "0857-0003-3015", address: "Jl. Setiabudi No. 199", email: "olivia@example.com", notes: "Beli biji kopi tiap bulan" },
    { name: "Putra Adinata", phone: "0857-0003-3016", address: "Kos Putra Dago Barat" },
    { name: "Rani Oktaviani", phone: "0857-0003-3017", address: "Jl. Siliwangi No. 6", birthday: "2001-12-01" },
    { name: "Satria Wibowo", phone: "0857-0003-3018", address: "Jl. Dago Giri No. 77", notes: "Pesan paket hadiah untuk klien kantor" },
  ],
  discounts: [
    { name: "Rabu Ngopi: Diskon 20% Semua Kopi", type: "percentage", value: 20, scope: "category", categories: ["kopi"], daysOfWeek: [3], startDaysAgo: 60, active: true },
    { name: "Paket Hemat: Potongan Rp10.000 Min. Rp100.000", type: "fixed_amount", value: 10000, scope: "min_purchase", minAmount: 100000, startDaysAgo: 40, active: true },
    { name: "Diskon Paket Hadiah Rp15.000", type: "fixed_amount", value: 15000, scope: "specific_items", items: ["paket_hadiah"], startDaysAgo: 30, active: true },
    { name: "Grand Opening Kios Kampus 30%", type: "percentage", value: 30, scope: "all_items", startDaysAgo: 120, endDaysAgo: 110, active: false },
  ],
  vouchers: [
    { code: "NGOPISENJA", type: "percentage", value: 10, minPurchase: 50000, maxDiscount: 15000, usageLimit: 200, perCustomer: 3, startDaysAgo: 40, endInDays: 30, active: true },
    { code: "MAHASISWA5K", type: "fixed_amount", value: 5000, minPurchase: 30000, usageLimit: 300, perCustomer: 5, startDaysAgo: 35, endInDays: 60, active: true },
    { code: "ULTAH50", type: "percentage", value: 50, minPurchase: 25000, maxDiscount: 30000, usageLimit: 50, perCustomer: 1, startDaysAgo: 200, endInDays: -150, active: false },
  ],
  expenseCategories: ["Sewa Tempat", "Gaji Karyawan", "Listrik", "Air", "Gas LPG", "Internet & Wi-Fi", "Perawatan Mesin Kopi", "Promosi & Media Sosial", "Kebersihan"],
  expenses: [
    { outlet: "dago", category: "Sewa Tempat", amount: 12000000, description: "Sewa bangunan kedai Dago bulan ini", daysAgo: 28 },
    { outlet: "kampus", category: "Sewa Tempat", amount: 3500000, description: "Sewa kios food court + bagi hasil", daysAgo: 28 },
    { outlet: "dago", category: "Gaji Karyawan", amount: 18500000, description: "Gaji barista, kasir, cook, helper (6 orang)", daysAgo: 29 },
    { outlet: "kampus", category: "Gaji Karyawan", amount: 5600000, description: "Gaji barista-kasir kios (2 orang)", daysAgo: 29 },
    { outlet: "dago", category: "Listrik", amount: 2350000, description: "Listrik kedai (mesin espresso, AC, chiller)", daysAgo: 24 },
    { outlet: "kampus", category: "Listrik", amount: 450000, description: "Listrik kios", daysAgo: 24 },
    { outlet: "dago", category: "Air", amount: 280000, description: "PDAM kedai", daysAgo: 22 },
    { outlet: "dago", category: "Gas LPG", amount: 630000, description: "Gas 12 kg × 3", daysAgo: 19 },
    { outlet: "dago", category: "Internet & Wi-Fi", amount: 650000, description: "Internet 100 Mbps kedai", daysAgo: 26 },
    { outlet: "kampus", category: "Internet & Wi-Fi", amount: 250000, description: "Paket data tablet kios", daysAgo: 26 },
    { outlet: "dago", category: "Perawatan Mesin Kopi", amount: 1200000, description: "Servis rutin mesin espresso & ganti gasket", daysAgo: 4 },
    { outlet: "dago", category: "Promosi & Media Sosial", amount: 1500000, description: "Iklan Instagram & endorse food vlogger", daysAgo: 12 },
    { outlet: "dago", category: "Kebersihan", amount: 350000, description: "Sabun, tisu, alat kebersihan", daysAgo: 9 },
    { outlet: "dago", category: "Gas LPG", amount: 630000, description: "Gas 12 kg × 3", daysAgo: 2 },
  ],
  drawerExpenses: [
    { reason: "Beli es batu tambahan", amount: 30000 },
    { reason: "Parkir & ongkos ojek belanja", amount: 20000 },
    { reason: "Beli galon air minum", amount: 21000 },
    { reason: "Beli lemon di pasar", amount: 35000 },
    { reason: "Tip kurir bakery", amount: 10000 },
  ],
  carts: [
    // Dine-in di Dago: duduk di meja, makan/minum, bayar di kasir.
    { weight: 18, orderType: "dine_in", outlets: ["dago"], lines: [
      drink("kopi_aren", [1, 2], { iced: 0.9, sweet: true, milk: true }),
      { item: "roti_bakar", qty: 1, chance: 0.3 }, { item: "croissant", qty: 1, chance: 0.25 },
    ] },
    { weight: 14, orderType: "dine_in", outlets: ["dago"], lines: [
      { item: "nasi_goreng", qty: 1, chance: 0.45, modifiers: [["", "", "telur_ceplok", "extra_nasi", "pedas"]] },
      { item: "katsu", qty: 1, chance: 0.35, modifiers: [["", "extra_nasi"]] },
      { item: "aglio", qty: 1, chance: 0.25 },
      { item: "mie_goreng", qty: 1, chance: 0.2, modifiers: [["", "telur_ceplok", "pedas"]] },
      drink("lemon_tea", 1, { iced: 1, sweet: true }, 0.5), drink("americano", 1, { iced: 0.7, extra: true }, 0.4),
      { item: "sandwich", qty: 1, chance: 0.2 }, { item: "air_mineral", qty: 1, chance: 0.2 },
    ] },
    { weight: 9, orderType: "dine_in", outlets: ["dago"], lines: [
      drink("latte", [1, 2], { iced: 0.5, milk: true, extra: true }), drink("matcha_latte", 1, { iced: 0.7, sweet: true, milk: true }, 0.6),
      drink("coklat", 1, { iced: 0.5, sweet: true, milk: true }, 0.4), drink("lychee_tea", [1, 2], { iced: 1, sweet: true }, 0.4),
      { item: "fries", qty: 1, chance: 0.6 }, { item: "pisang_goreng", qty: 1, chance: 0.4 }, { item: "cheesecake", qty: [1, 2], chance: 0.3 },
    ] },
    { weight: 5, orderType: "dine_in", outlets: ["dago"], lines: [
      drink("v60", 1, {}), drink("espresso", 1, {}, 0.3), drink("cappuccino", 1, { iced: 0.2, milk: true }, 0.4),
      { item: "croissant", qty: 1, chance: 0.5 }, { item: "brownies", qty: 1, chance: 0.4 },
    ] },
    // Takeaway (kedua outlet).
    { weight: 24, orderType: "takeaway", lines: [drink("kopi_aren", 1, { iced: 1, sweet: true, milk: true, takeaway: true }), { item: "donat", qty: [1, 2], chance: 0.2 }] },
    { weight: 10, orderType: "takeaway", lines: [
      drink("americano", [1, 2], { iced: 0.8, extra: true, takeaway: true }), drink("caramel", 1, { iced: 0.8, milk: true, extra: true, takeaway: true }, 0.5),
      drink("latte", 1, { iced: 0.6, milk: true, takeaway: true }, 0.4),
    ] },
    { weight: 9, orderType: "takeaway", lines: [
      drink("matcha_latte", 1, { iced: 0.9, sweet: true, milk: true, takeaway: true }, 0.6), drink("lemon_tea", 1, { iced: 1, sweet: true, takeaway: true }, 0.5),
      { item: "croissant", qty: 1, chance: 0.4 }, { item: "brownies", qty: 1, chance: 0.4 }, { item: "roti_bakar", qty: 1, chance: 0.2 },
    ] },
    { weight: 6, orderType: "takeaway", outlets: ["kampus"], lines: [
      drink("kopi_aren", [3, 8], { iced: 1, sweet: true, takeaway: true }), drink("lychee_tea", [1, 4], { iced: 1, sweet: true, takeaway: true }, 0.5),
      { item: "roti_bakar", qty: [1, 3], chance: 0.4 },
    ] },
    { weight: 3, orderType: "retail", outlets: ["dago"], lines: [
      { item: "biji_house", qty: [1, 2], chance: 0.6 }, { item: "biji_gayo", qty: 1, chance: 0.4 }, { item: "drip_bag", qty: [1, 2], chance: 0.4 },
      { item: "tumbler", qty: 1, chance: 0.15 }, { item: "paket_hadiah", qty: 1, chance: 0.1 },
    ] },
    { weight: 2, orderType: "retail", outlets: ["kampus"], lines: [{ item: "drip_bag", qty: 1 }, { item: "biji_house", qty: 1, chance: 0.3 }] },
    { weight: 6, orderType: "delivery", outlets: ["dago"], lines: [
      drink("kopi_aren", [2, 4], { iced: 1, sweet: true, takeaway: true }), drink("matcha_latte", 1, { iced: 1, sweet: true, takeaway: true }, 0.4),
      { item: "nasi_goreng", qty: [1, 2], chance: 0.4 }, { item: "fries", qty: 1, chance: 0.3 },
    ] },
    // Meja yang masih terisi & belum bayar (open bill hari ini).
    { weight: 2, orderType: "dine_in", outlets: ["dago"], openBill: true, lines: [
      drink("latte", [1, 3], { iced: 0.5, milk: true }), drink("kopi_aren", [1, 2], { iced: 1, sweet: true }),
      { item: "fries", qty: 1, chance: 0.6 }, { item: "roti_bakar", qty: 1, chance: 0.5 },
    ] },
    { weight: 2, orderType: "dine_in", outlets: ["dago"], openBill: true, lines: [
      { item: "katsu", qty: [1, 2] }, { item: "nasi_goreng", qty: 1, chance: 0.6, modifiers: [["telur_ceplok", "pedas"]] },
      drink("lemon_tea", [1, 2], { iced: 1, sweet: true }), drink("americano", 1, { iced: 0.8 }, 0.5),
    ] },
    { weight: 1, orderType: "dine_in", outlets: ["dago"], openBill: true, lines: [
      drink("v60", [1, 2], {}), { item: "cheesecake", qty: 1 }, { item: "brownies", qty: 1, chance: 0.5 },
    ] },
  ],
  tables: [
    ...[["Meja 1", 2], ["Meja 2", 2], ["Meja 3", 4], ["Meja 4", 4], ["Meja 5", 4], ["Meja 6", 6]].map(([name, capacity]) => ({ outlet: "dago", name: String(name), area: "Indoor", capacity: Number(capacity) })),
    ...[1, 2, 3, 4].map((n) => ({ outlet: "dago", name: `Teras ${n}`, area: "Teras (smoking)", capacity: 4 })),
    { outlet: "dago", name: "Sofa A", area: "Lantai 2", capacity: 6 },
    { outlet: "dago", name: "Sofa B", area: "Lantai 2", capacity: 6 },
    { outlet: "dago", name: "Bar 1", area: "Bar", capacity: 1 },
    { outlet: "dago", name: "Bar 2", area: "Bar", capacity: 1 },
    { outlet: "dago", name: "Ruang Meeting", area: "Lantai 2", capacity: 10, status: "reserved" },
    { outlet: "dago", name: "Teras 5", area: "Teras (smoking)", capacity: 4, status: "inactive" },
  ],
  bookingNotes: [],
  openBillNotes: [
    "Meja kerja, nambah pesanan nanti",
    "Arisan kecil, bayar terakhir",
    "Tunggu teman datang",
    "Rapat komunitas, bill digabung",
  ],
};
