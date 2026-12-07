import type { BusinessSettings, UserRole } from "@/lib/types";
import { PERMISSIONS } from "@/lib/hooks/use-permissions";
import { MANAGEMENT_ROLES } from "@/lib/hooks/use-management-guard";

// Isi halaman Bantuan. Setiap kalimat harus cocok dengan label tombol dan aturan
// yang berlaku di aplikasi — perbarui di sini saat fiturnya berubah.

export interface HelpContext {
  role: UserRole;
  permissions: string[];
  settings: BusinessSettings | null;
}

type Condition = (ctx: HelpContext) => boolean;

const isManager: Condition = (c) => MANAGEMENT_ROLES.includes(c.role);
/** Pengaturan hanya untuk pemilik & admin. */
export const canOpenSettings: Condition = (c) => c.role === "owner" || c.role === "admin";
const isStaff: Condition = (c) => !isManager(c);
const can =
  (permission: string): Condition =>
  (c) =>
    isManager(c) || c.permissions.includes(permission);
const feature =
  (
    key: "enable_tables" | "enable_kasbon" | "enable_loyalty" | "enable_bookings" | "enable_commission" | "enable_preorders",
  ): Condition =>
  (c) =>
    !!c.settings?.[key];
const all =
  (...conditions: Condition[]): Condition =>
  (c) =>
    conditions.every((condition) => condition(c));
const any =
  (...conditions: Condition[]): Condition =>
  (c) =>
    conditions.some((condition) => condition(c));

export type TopicId =
  | "jual"
  | "kas"
  | "stok"
  | "pembelian"
  | "pelanggan"
  | "promo"
  | "booking"
  | "pesanan"
  | "faktur"
  | "laporan"
  | "pengaturan";

export const TOPICS: Array<{ id: TopicId; label: string }> = [
  { id: "jual", label: "Berjualan" },
  { id: "kas", label: "Kas & shift" },
  { id: "stok", label: "Produk & stok" },
  { id: "pembelian", label: "Pembelian" },
  { id: "pelanggan", label: "Pelanggan" },
  { id: "promo", label: "Promo & voucher" },
  { id: "booking", label: "Booking & komisi" },
  { id: "pesanan", label: "Pesanan & catering" },
  { id: "faktur", label: "Faktur / invoice" },
  { id: "laporan", label: "Laporan & biaya" },
  { id: "pengaturan", label: "Pengaturan" },
];

export interface HelpGuide {
  id: string;
  topic: TopicId;
  title: string;
  steps: string[];
  note?: string;
  link?: { href: string; label: string };
  /** Kosong = untuk semua orang. */
  when?: Condition;
}

export interface HelpFaq {
  id: string;
  topic: TopicId;
  question: string;
  answer: string;
  link?: { href: string; label: string };
  when?: Condition;
}

export interface ShortcutGroup {
  id: string;
  title: string;
  items: Array<{ keys: string[]; action: string }>;
}

/** Nama menu order yang ditahan mengikuti fitur meja. */
const heldMenu = (c: HelpContext) => (c.settings?.enable_tables ? "Meja / Order" : "Hold Order");

export function guidesFor(ctx: HelpContext): HelpGuide[] {
  const held = heldMenu(ctx);
  const tables = !!ctx.settings?.enable_tables;
  const loyalty = !!ctx.settings?.enable_loyalty;
  const guides: HelpGuide[] = [
    // ---------------------------------------------------------------- berjualan
    {
      id: "jual-bayar",
      topic: "jual",
      title: "Menjual dan menerima bayar",
      steps: [
        "Di Kasir, ketuk produk. Bisa juga cari nama atau scan barcode, lalu tekan Enter.",
        "Produk ingin tampil berderet supaya lebih banyak terlihat? Tekan tombol tampilan di samping kolom cari untuk memilih Kotak atau Daftar. Pilihan ini hanya berlaku di perangkat itu.",
        "Bila diminta, pilih varian, pilihan tambahan, atau isi harga.",
        "Barang bersatuan desimal (mis. kg): ketik jumlahnya, mis. 3,5 atau 3.5, lalu Enter. Di keranjang, ketuk angkanya untuk mengubah.",
        "Tekan Bayar (F9).",
        "Pilih Uang Pas, nominal cepat, atau metode lain. Satu transaksi boleh memakai beberapa metode.",
        "Tekan Simpan (F9). Struk bisa dicetak atau dikirim lewat WhatsApp.",
      ],
      link: { href: "/transactions", label: "Buka Kasir" },
    },
    {
      id: "jual-pelanggan",
      topic: "jual",
      title: loyalty ? "Pelanggan, poin, voucher, dan pajak" : "Pelanggan, voucher, dan pajak",
      steps: [
        "Pilih pelanggan di baris Pelanggan di atas keranjang, atau tekan ikon orang-plus di sampingnya untuk mendaftarkannya.",
        ...(loyalty ? ["Poin pelanggan terpilih bisa dipakai sebagai potongan saat membayar."] : []),
        "Punya kode voucher? Tekan tombol Voucher di bawah daftar produk (atau F5) dan ketik kodenya. Voucher berbatas per pelanggan meminta Anda memilih pelanggan dulu.",
        "Tekan F6 untuk melihat pajak dan biaya yang sedang berlaku.",
      ],
      link: { href: "/transactions", label: "Buka Kasir" },
    },
    {
      id: "jual-tahan",
      topic: "jual",
      title: tables ? "Order meja dan bayar belakangan" : "Bayar belakangan (Hold Order)",
      steps: [
        tables
          ? "Isi keranjang, pilih meja bila perlu, lalu tekan Hold Order (F8)."
          : "Isi keranjang lalu tekan Hold Order (F8).",
        `Order tersimpan di menu ${held}.`,
        "Buka ordernya untuk menambah pesanan kapan saja.",
        "Tekan Bayar saat pelanggan selesai.",
      ],
      link: { href: "/tables", label: `Buka ${held}` },
    },
    ...(tables
      ? [
          {
            id: "jual-meja",
            topic: "jual" as const,
            title: "Buka, pindah, dan kelola meja",
            steps: [
              "Di Meja / Order, ketuk meja kosong untuk membukanya. Isi jumlah tamu, pelanggan, dan catatan bila perlu — pesanan boleh menyusul.",
              "Kartu meja terisi menampilkan pelanggan, lama duduk, dan total. Tekan Bayar di kartu untuk langsung membayar.",
              "Tamu pindah tempat? Buka mejanya lalu tekan Pindah meja / ubah tamu. Pesanan dan tagihan ikut pindah, meja lama kosong lagi.",
              "Order yang ditahan tanpa meja bisa didudukkan ke meja dari halaman ordernya (Dudukkan ke meja).",
            ],
            note: isManager(ctx)
              ? "Tambah meja lewat Meja baru. Menu ⋯ di kartu meja untuk mengubah, menandai dipesan, atau menonaktifkan. Meja yang masih terisi tidak bisa diubah statusnya."
              : "Menambah, mengubah, atau menonaktifkan meja dilakukan pemilik atau manajer.",
            link: { href: "/tables", label: "Buka Meja / Order" },
          },
        ]
      : []),
    {
      id: "jual-koreksi",
      topic: "jual",
      title: "Membatalkan transaksi atau refund",
      steps: [
        "Buka Riwayat lalu pilih transaksinya.",
        "Batalkan: untuk salah input. Hanya bisa selagi shift laci transaksi itu masih buka. Transaksi tanpa shift hanya bisa dibatalkan di hari yang sama.",
        "Refund: untuk barang yang dikembalikan. Pilih barang dan jumlahnya. Refund tunai butuh shift yang terbuka.",
        "Tulis alasannya. Keduanya dicatat beserta siapa pelakunya.",
      ],
      note:
        isManager(ctx) ||
        ctx.permissions.includes(PERMISSIONS.VOID_TRANSACTION) ||
        ctx.permissions.includes(PERMISSIONS.REFUND_TRANSACTION)
          ? "Tombol hanya muncul untuk izin yang Anda punya."
          : "Akun Anda belum punya izin void atau refund — minta manajer yang melakukannya.",
      link: { href: "/history", label: "Buka Riwayat" },
    },
    {
      id: "jual-struk",
      topic: "jual",
      title: "Cetak ulang atau kirim struk",
      steps: ["Buka Riwayat lalu pilih transaksinya.", "Tekan Cetak, atau kirim lewat WhatsApp ke nomor pelanggan."],
      link: { href: "/history", label: "Buka Riwayat" },
    },

    // --------------------------------------------------------------------- kas
    {
      id: "kas-buka",
      topic: "kas",
      title: "Buka shift sebelum berjualan",
      steps: [
        "Buka Kas & Laci, atau tekan Buka shift di bagian bawah menu samping.",
        "Pastikan outlet yang aktif sudah benar.",
        "Hitung uang di laci dan isi sebagai uang awal.",
        "Tekan Buka Shift. Mulai sekarang penjualan tunai tercatat ke laci.",
      ],
      link: { href: "/cashdrawer", label: "Buka Kas & Laci" },
    },
    {
      id: "kas-catat",
      topic: "kas",
      title: "Mencatat uang masuk atau keluar laci",
      steps: [
        "Di Kas & Laci, pakai formulir Catat kas.",
        "Pilih Kas masuk atau Kas keluar.",
        "Isi nominal dan alasannya, lalu simpan.",
      ],
      note: "Setiap rupiah yang keluar-masuk di luar penjualan perlu dicatat supaya tutup shift tidak selisih.",
      link: { href: "/cashdrawer", label: "Buka Kas & Laci" },
    },
    {
      id: "kas-tutup",
      topic: "kas",
      title: "Tutup shift",
      steps: [
        "Tekan Tutup shift.",
        "Hitung uang fisik di laci dan isi jumlahnya.",
        "Periksa selisihnya: Pas, Lebih, atau Kurang. Tulis catatan bila ada selisih.",
        "Tekan Tutup Shift untuk menyelesaikan.",
      ],
      note: "Order yang masih ditahan tidak ikut terhitung sampai dibayar.",
      link: { href: "/cashdrawer", label: "Buka Kas & Laci" },
    },
    {
      id: "kas-ganti",
      topic: "kas",
      title: "Ganti kasir",
      steps: [
        "Buka menu akun lalu pilih Keluar / ganti kasir.",
        "Bila pergantian shift, tutup shift dulu — keluar tidak menutup shift.",
        "Kasir berikutnya masuk dengan PIN atau email.",
      ],
    },

    // -------------------------------------------------------------------- stok
    {
      id: "stok-produk",
      topic: "stok",
      title: "Menambah produk atau jasa",
      steps: [
        "Di Produk, tekan Produk Baru.",
        "Pilih jenisnya: Barang, Jasa, Paket, atau Bahan baku.",
        "Isi nama, kategori, harga jual, dan modal.",
        "Pilih cara stoknya: stok produk ini, dari bahan baku, atau tanpa stok. Lalu simpan.",
      ],
      note: "Varian, pilihan tambahan, harga bertingkat, dan resep ada di bagian lipat di bawah formulir.",
      link: { href: "/catalog", label: "Buka Produk" },
      when: isManager,
    },
    {
      id: "stok-sesuaikan",
      topic: "stok",
      title: "Menyesuaikan stok",
      steps: [
        "Di Stok, ketuk barangnya.",
        "Pilih Barang masuk, Barang keluar, atau Hitung ulang.",
        "Isi jumlah dan alasannya, lalu simpan.",
        "Untuk banyak barang sekaligus, pakai Sesuaikan massal.",
      ],
      note: "Barang keluar beralasan Rusak atau Kedaluwarsa dicatat sebagai barang terbuang.",
      link: { href: "/stock", label: "Buka Stok" },
      when: isManager,
    },
    {
      id: "stok-opname",
      topic: "stok",
      title: "Stock opname dan transfer antar outlet",
      steps: [
        "Di Stok, tekan Transfer & opname.",
        "Tab Stock Opname: buat daftar hitung, isi jumlah fisik (tersimpan otomatis), lalu selesaikan.",
        "Tab Transfer Stok: pilih outlet asal dan tujuan, kirim, lalu terima di outlet tujuan.",
      ],
      link: { href: "/stock/transfers", label: "Buka Transfer & opname" },
      when: isManager,
    },

    // --------------------------------------------------------------- pembelian
    {
      id: "beli-pesan",
      topic: "pembelian",
      title: "Memesan barang ke supplier",
      steps: [
        "Di Pembelian, tekan PO baru.",
        "Pilih supplier dan outlet tujuan.",
        "Cari barang, atau tekan Tambah yang perlu restok. Isi jumlah dan harga beli.",
        "Simpan draf.",
        "Di halaman PO, tekan Kirim ke supplier (WhatsApp) atau Tandai dipesan.",
      ],
      link: { href: "/purchases", label: "Buka Pembelian" },
      when: isManager,
    },
    {
      id: "beli-terima",
      topic: "pembelian",
      title: "Mencatat barang datang dari PO",
      steps: [
        "Buka PO-nya lalu tekan Terima barang.",
        "Isi jumlah yang benar-benar datang. Boleh bertahap.",
        "Bila harga di nota berbeda, ubah lewat Harga di nota berbeda.",
        "Lampirkan foto nota bila ada, lalu Simpan penerimaan.",
      ],
      note: "Sisa barang tidak akan dikirim? Pilih Tutup PO di menu ⋯.",
      link: { href: "/purchases", label: "Buka Pembelian" },
      when: isManager,
    },
    {
      id: "beli-bayar",
      topic: "pembelian",
      title: "Bayar supplier dan retur barang",
      steps: [
        "Di halaman PO, tekan Catat pembayaran. Bisa dicicil.",
        "Barang rusak atau salah kirim: menu ⋯ lalu Retur barang ke supplier.",
        "Bila jadi lebih bayar, tekan Catat uang kembali setelah supplier mengembalikannya.",
        "Pantau utang di Laporan, tab Utang Supplier.",
      ],
      link: { href: "/purchases", label: "Buka Pembelian" },
      when: isManager,
    },
    {
      id: "beli-kasir",
      topic: "pembelian",
      title: "Menerima kiriman supplier",
      steps: [
        "Buka menu Terima Barang.",
        "Pilih kiriman yang datang, lalu tekan Terima barang.",
        "Hitung dan isi jumlah yang benar-benar datang.",
        "Lampirkan foto nota bila ada, lalu simpan.",
      ],
      note: "Kiriman tidak ada di daftar? Pastikan outlet aktif benar, lalu hubungi manajer.",
      link: { href: "/receiving", label: "Buka Terima Barang" },
      when: all(isStaff, can(PERMISSIONS.RECEIVE_PURCHASE)),
    },

    // --------------------------------------------------------------- pelanggan
    {
      id: "pelanggan-baru",
      topic: "pelanggan",
      title: "Mendaftarkan pelanggan di kasir",
      steps: [
        "Di baris Pelanggan di atas keranjang, tekan ikon orang-plus (Pelanggan baru).",
        "Isi nama (wajib), nomor HP, dan email bila ada.",
        "Simpan — pelanggan langsung terpilih untuk transaksi ini.",
      ],
      link: { href: "/transactions", label: "Buka Kasir" },
    },
    {
      id: "pelanggan-kasbon",
      topic: "pelanggan",
      title: "Menjual dengan kasbon",
      steps: [
        "Pilih pelanggannya lebih dulu.",
        "Tekan Bayar, lalu pilih metode Kasbon. Boleh digabung dengan uang muka.",
        "Simpan.",
      ],
      note: "Kasbon ditolak bila melebihi limit kasbon pelanggan. Limit diatur manajemen di data pelanggan.",
      link: { href: "/transactions", label: "Buka Kasir" },
      when: feature("enable_kasbon"),
    },
    {
      id: "pelanggan-cicilan",
      topic: "pelanggan",
      title: "Mengatur limit dan menerima cicilan kasbon",
      steps: [
        "Di Pelanggan, buka data pelanggannya.",
        "Isi Limit kasbon lewat ubah data pelanggan.",
        "Saat pelanggan membayar, tekan Terima cicilan dan isi nominalnya.",
        "Bila dibayar tunai dan shift terbuka, centang Masuk ke laci sudah aktif — uangnya tercatat sebagai Kas Masuk. Tidak perlu dicatat ulang di Kas & Laci.",
        "Salah catat? Tekan Batalkan di baris cicilannya dan tulis alasannya. Kasbon terbuka lagi, dan uangnya keluar dari laci bila shift-nya masih buka.",
      ],
      link: { href: "/customers", label: "Buka Pelanggan" },
      when: all(isManager, feature("enable_kasbon")),
    },

    // ------------------------------------------------------------------- promo
    {
      id: "promo-buat",
      topic: "promo",
      title: "Membuat promo atau voucher",
      steps: [
        "Buka Promo / Diskon.",
        "Promo otomatis berlaku sendiri sesuai jadwal dan syaratnya.",
        "Voucher berupa kode: buat kodenya, atur batas pakai, lalu bagikan ke pelanggan.",
        "Di kasir, kode voucher diketik lewat tombol Voucher (F5).",
      ],
      link: { href: "/promotions", label: "Buka Promo / Diskon" },
      when: isManager,
    },

    // ----------------------------------------------------------------- booking
    {
      id: "booking-jadwal",
      topic: "booking",
      title: "Mengatur booking sampai dibayar",
      steps: [
        "Tekan Booking Baru: pilih layanan, pelanggan, dan jadwal.",
        "Tekan Konfirmasi, lalu Mulai layanan saat pengerjaan dimulai.",
        "Tekan Tandai selesai.",
        "Tekan Bayar di kasir — layanan masuk ke keranjang dan dibayar seperti biasa.",
      ],
      link: { href: "/bookings", label: "Buka Booking" },
      when: all(feature("enable_bookings"), any(isManager, (c) => c.role === "cashier")),
    },
    {
      id: "booking-komisi",
      topic: "booking",
      title: "Komisi karyawan",
      steps: [
        "Di formulir produk, buka bagian Komisi karyawan dan atur persen atau nominalnya.",
        "Saat menjual layanan, pilih karyawan yang mengerjakan.",
        "Di Booking & Komisi, buka tab Komisi lalu Bayar komisi.",
      ],
      note: "Pembayaran komisi otomatis tercatat sebagai pengeluaran.",
      link: { href: "/bookings", label: "Buka Booking & Komisi" },
      when: all(isManager, feature("enable_commission")),
    },

    // ----------------------------------------------------------------- pesanan
    {
      id: "pesanan-catat",
      topic: "pesanan",
      title: "Mencatat pesanan catering atau kue",
      steps: [
        "Buka Pesanan lalu tekan Pesanan Baru.",
        "Ketuk menu yang dipesan dan atur jumlahnya, misalnya 100 nasi box.",
        "Pilih pemesan, tanggal & jam, lalu Diantar (isi alamat & ongkos kirim) atau Diambil sendiri.",
        "Bila pelanggan membayar uang muka, pilih metodenya di bagian DP, isi nominal atau ketuk 30%/50%.",
        "Tekan Simpan pesanan. Harga dikunci saat itu; stok belum dipotong.",
      ],
      note: "DP tunai masuk ke laci shift yang sedang buka sebagai Kas Masuk.",
      link: { href: "/preorders/new", label: "Buat pesanan" },
      when: all(feature("enable_preorders"), any(isManager, (c) => c.role === "cashier")),
    },
    {
      id: "pesanan-selesai",
      topic: "pesanan",
      title: "Menyerahkan dan melunasi pesanan",
      steps: [
        "Di detail pesanan, tandai tahap Diproses saat mulai dimasak, lalu Siap.",
        "DP tambahan bisa dicatat kapan saja lewat Terima DP.",
        "Saat pesanan diserahkan, tekan Selesaikan & lunasi lalu bayar sisa tagihannya. Bila DP sudah menutup semuanya, cukup tekan Lunasi & Selesaikan.",
        "Pelanggan langganan boleh membayar sisa dengan Kasbon.",
      ],
      note: "Stok bahan (resep, isi paket) dipotong saat pesanan diselesaikan.",
      link: { href: "/preorders", label: "Buka Pesanan" },
      when: all(feature("enable_preorders"), any(isManager, (c) => c.role === "cashier")),
    },
    {
      id: "pesanan-bahan",
      topic: "pesanan",
      title: "Menghitung kebutuhan bahan",
      steps: [
        "Buka Pesanan, tab Kebutuhan bahan.",
        "Pilih Hari ini, Besok, atau rentang tanggal antar.",
        "Lihat jumlah menu yang harus dibuat dan bahan yang kurang dibanding stok sekarang.",
        "Tekan Beli kekurangan untuk membuat pembelian berisi bahan yang kurang, atau Cetak daftar untuk dapur.",
      ],
      note: "Bahan terhitung dari resep produk — atur resep di Produk supaya hasilnya lengkap.",
      link: { href: "/preorders?tab=needs", label: "Buka Kebutuhan bahan" },
      when: feature("enable_preorders"),
    },
    // ------------------------------------------------------------------ faktur
    {
      id: "faktur-satu",
      topic: "faktur",
      title: "Mencetak faktur (invoice) untuk satu transaksi",
      steps: [
        "Buka transaksinya dari Riwayat, lalu tekan Faktur. Tombol yang sama ada di layar setelah pembayaran.",
        "Periksa Faktur kepada dan alamatnya — terisi dari data pelanggan bila ada. Atur tanggal faktur dan jatuh tempo bila perlu.",
        "Tekan Simpan faktur. Nomor faktur (FKT/tahun/bulan/urutan) dibuat otomatis.",
        "Tekan Cetak / simpan PDF. Pilih kertas A4; pilih Simpan sebagai PDF untuk mengirim file-nya.",
      ],
      note: "Hanya transaksi yang sudah selesai bisa difakturkan — bukan open bill, transaksi batal, atau refund.",
      link: { href: "/history", label: "Buka Riwayat" },
      when: any(isManager, (c) => c.role === "cashier"),
    },
    {
      id: "faktur-gabung",
      topic: "faktur",
      title: "Satu faktur untuk beberapa transaksi (mis. servis 3 unit)",
      steps: [
        "Catat tiap unit sebagai transaksi sendiri atas nama pelanggan yang sama. Bila dibayar belakangan, bayar dengan Kasbon.",
        "Buka Faktur, tekan Faktur Baru, lalu tambahkan transaksi-transaksinya dari daftar Tambah transaksi.",
        "Isi judul tiap bagian, mis. Perbaikan PC Ruang Sidang 1. Atur urutannya dengan tombol panah.",
        "Tekan Simpan faktur. Tiap bagian tampil dengan rincian dan subtotalnya sendiri, lalu total semuanya di bawah.",
      ],
      note: "Satu transaksi hanya bisa masuk satu faktur. Transaksi dari pelanggan berbeda tidak bisa digabung.",
      link: { href: "/invoices/new", label: "Buat faktur" },
      when: any(isManager, (c) => c.role === "cashier"),
    },
    {
      id: "faktur-bayar",
      topic: "faktur",
      title: "Menerima pembayaran faktur",
      steps: [
        "Buka fakturnya, lalu tekan Terima pembayaran.",
        "Isi jumlah yang dibayar dan metodenya, mis. Transfer.",
        "Simpan. Kasbon tiap transaksi dilunasi mulai dari bagian paling atas; status faktur berubah jadi Dibayar sebagian atau Lunas.",
      ],
      note: "Pembayaran tunai bisa langsung masuk laci shift yang sedang buka, sama seperti cicilan kasbon.",
      link: { href: "/invoices?status=unpaid", label: "Buka Faktur" },
      when: all(any(isManager, (c) => c.role === "cashier"), feature("enable_kasbon")),
    },
    {
      id: "faktur-ubah",
      topic: "faktur",
      title: "Mengubah atau membatalkan faktur",
      steps: [
        "Di faktur, tekan Ubah untuk mengganti penerima, tanggal, catatan, judul bagian, atau transaksi di dalamnya. Nomor faktur tidak berubah.",
        "Angka tiap bagian selalu mengikuti transaksinya — harga diubah lewat transaksinya, bukan di faktur.",
        "Manajemen bisa membatalkan faktur lewat menu ⋯ › Batalkan faktur dengan alasan. Pembatalan tercatat di Log Aktivitas.",
      ],
      note: "Transaksi yang tercantum di faktur tidak bisa dibatalkan atau direfund. Keluarkan dari faktur atau batalkan fakturnya dulu.",
      when: any(isManager, (c) => c.role === "cashier"),
    },
    {
      id: "pesanan-invoice",
      topic: "pesanan",
      title: "Mengirim invoice atau penawaran harga",
      steps: [
        "Di detail pesanan, tekan Invoice.",
        "Pilih Invoice (dengan DP dan sisa tagihan) atau Penawaran harga.",
        "Tekan Cetak / simpan PDF, lalu kirim file-nya ke pelanggan. Tombol WhatsApp mengirim ringkasan pesanan.",
      ],
      when: all(feature("enable_preorders"), any(isManager, (c) => c.role === "cashier")),
    },

    // ----------------------------------------------------------------- laporan
    {
      id: "laporan-dashboard",
      topic: "laporan",
      title: "Memantau usaha di Dashboard",
      steps: [
        "Buka Dashboard lalu pilih Hari ini, 7 hari, atau Bulan ini. Bila punya beberapa outlet, pilih cakupannya.",
        "Panah pada angka membandingkan dengan periode sebelumnya sampai jam yang sama.",
        "Selesaikan butir di Perlu perhatian — mengetuknya membuka halaman terkait.",
        "Tekan Kirim ringkasan untuk mengirim rangkuman lewat WhatsApp.",
      ],
      note: "Pemilik dan admin bisa mengatur target omzet lewat tombol Target dan melihat Aktivitas sensitif.",
      link: { href: "/dashboard", label: "Buka Dashboard" },
      when: isManager,
    },
    {
      id: "laporan-baca",
      topic: "laporan",
      title: "Membaca laporan",
      steps: [
        "Buka Laporan dan pilih rentang tanggal. Laporan mengikuti outlet aktif.",
        "Pindah tab: Ringkasan, Penjualan, Produk, Laba Rugi, atau Utang Supplier.",
        "Tekan Ekspor untuk mengunduh file CSV.",
      ],
      link: { href: "/reports", label: "Buka Laporan" },
      when: isManager,
    },
    {
      id: "laporan-biaya",
      topic: "laporan",
      title: "Mencatat pengeluaran",
      steps: [
        "Di Pengeluaran, tekan Catat pengeluaran.",
        "Isi nominal, kategori, dan keterangannya.",
        "Centang Dibayar dari uang laci bila uangnya diambil dari laci kasir.",
        "Lampirkan foto nota, lalu simpan.",
      ],
      note: "Pembayaran ke supplier dicatat di halaman PO, bukan sebagai pengeluaran.",
      link: { href: "/expenses", label: "Buka Pengeluaran" },
      when: isManager,
    },

    {
      id: "impor-produk",
      topic: "stok",
      title: "Memasukkan banyak produk sekaligus dari Excel",
      steps: [
        "Di Produk, tekan Impor, lalu Unduh template (atau pakai file Anda sendiri dengan judul kolom Nama dan Harga jual).",
        "Isi di Excel atau Google Sheets. Harga boleh ditulis 15000, 15.000, atau Rp 15.000; stok pecahan pakai koma (2,5).",
        "Simpan sebagai CSV lalu tekan Pilih file — atau salin selnya dan tekan Tempel.",
        "Periksa pratinjau: Baru akan disimpan, Dilewati sudah ada di katalog, Bermasalah perlu diperbaiki.",
        "Tekan Impor. Bila ada stok awal, pilih dulu outlet tujuannya.",
      ],
      note: "Kategori dan satuan yang belum ada dibuat otomatis. Produk yang namanya sudah ada tidak ditimpa, jadi file yang sama aman diimpor ulang.",
      link: { href: "/catalog/import", label: "Buka Impor Produk" },
      when: isManager,
    },

    {
      id: "printer-bluetooth",
      topic: "jual",
      title: "Mencetak struk ke printer thermal Bluetooth",
      steps: [
        "Nyalakan printer thermal dan dekatkan ke tablet/HP (tidak perlu dipasangkan lewat pengaturan Bluetooth Android).",
        "Buka menu akun (pojok kanan atas) → Printer struk, pilih Printer Bluetooth dan lebar kertasnya (58 atau 80 mm).",
        "Tekan Hubungkan, pilih nama printer, lalu Cetak halaman tes.",
        "Setelah itu tombol Cetak struk dan Simpan & Cetak di kasir langsung mencetak tanpa dialog.",
      ],
      note: "Butuh Chrome/Edge di Android atau Windows dan alamat https; belum bisa di iPad/iPhone. Setelah halaman dimuat ulang, tekan Cetak struk sekali untuk menghubungkan lagi. Printer Bluetooth lama tanpa BLE tetap bisa dipakai lewat dialog cetak browser bila sudah terpasang di perangkat.",
    },
    {
      id: "pasang-aplikasi",
      topic: "pengaturan",
      title: "Memasang BisnisMu di tablet atau HP kasir",
      steps: [
        "Buka BisnisMu di Chrome (Android/Windows) atau Safari (iPad/iPhone) memakai alamat https usaha Anda.",
        "Chrome: menu ⋮ → Instal aplikasi / Tambahkan ke layar utama. Safari: tombol Bagikan → Tambahkan ke Layar Utama.",
        "Buka dari ikon BisnisMu di layar utama — tampil layar penuh tanpa bilah alamat.",
        "Tampilan terlalu besar atau kecil? Ketuk avatar di kanan atas → Ukuran tampilan → Kecil, Normal, atau Besar. Pilihan ini hanya berlaku di perangkat itu.",
      ],
      note: "Bila internet atau server terputus, muncul peringatan kuning di atas layar. Jangan muat ulang halaman selama itu; setelah tersambung tekan Simpan lagi — transaksi tidak akan tercatat ganda.",
    },

    // -------------------------------------------------------------- pengaturan
    {
      id: "atur-usaha",
      topic: "pengaturan",
      title: "Profil usaha dan struk",
      steps: [
        "Di Pengaturan, bagian Usaha & Struk, isi profil, zona waktu, dan teks struk.",
        "Di bagian Outlet, isi alamat dan telepon — keduanya tampil di struk.",
        "Untuk kop faktur A4: isi alamat, telepon, dan email usaha, lalu pilih Logo usaha (langsung tersimpan).",
        "Tekan Simpan.",
      ],
      note: "Teks bawah struk ikut tampil di catatan faktur — cocok untuk nomor rekening.",
      link: { href: "/settings#usaha", label: "Buka Usaha & Struk" },
      when: canOpenSettings,
    },
    {
      id: "atur-pengguna",
      topic: "pengaturan",
      title: "Menambah karyawan, PIN, dan izin",
      steps: [
        "Di Pengaturan, bagian Pengguna & Izin, tekan Tambah.",
        "Isi nama, email untuk login, password (minimal 8 karakter), dan perannya.",
        "Isi PIN 4–6 digit supaya bisa masuk cepat di perangkat kasir.",
        "Untuk kasir atau staf, centang izin yang diberikan: void, refund, atau terima barang.",
      ],
      link: { href: "/settings#pengguna", label: "Buka Pengguna & Izin" },
      when: canOpenSettings,
    },
    {
      id: "atur-toko",
      topic: "pengaturan",
      title: "Pajak, metode pembayaran, dan fitur",
      steps: [
        "Pajak & Biaya: tambah PPN atau service charge.",
        "Metode Pembayaran: tambah QRIS atau transfer beserta biayanya.",
        "Fitur: nyalakan meja, pesanan (pre-order), kasbon, loyalti, booking, atau komisi sesuai kebutuhan.",
      ],
      link: { href: "/settings#fitur", label: "Buka Pengaturan" },
      when: canOpenSettings,
    },
    {
      id: "warna-tema",
      topic: "pengaturan",
      title: "Mengganti warna tema aplikasi",
      steps: [
        "Di Pengaturan, buka bagian Warna Tema.",
        "Pilih salah satu warna; tampilan langsung berubah sebagai pratinjau.",
        "Tekan Simpan supaya berlaku untuk semua pengguna usaha ini, atau Batalkan untuk kembali.",
      ],
      note: "Hanya pemilik yang bisa mengganti. Warna bawaan Biru. Warna merah, kuning, dan hijau penanda status tidak berubah, begitu juga ikon aplikasi di layar utama dan struk yang dibuka pembeli.",
      link: { href: "/settings#tampilan", label: "Buka Warna Tema" },
      when: (c) => c.role === "owner",
    },
    {
      id: "log-aktivitas",
      topic: "pengaturan",
      title: "Memeriksa siapa membatalkan, refund, atau mengubah harga",
      steps: [
        "Di Pengaturan, buka bagian Log Aktivitas.",
        "Pilih tanggal, lalu saring jenisnya (mis. Batal & refund) atau penggunanya.",
        "Tekan satu baris untuk melihat nilai sebelum dan sesudah diubah, lalu tekan nama datanya untuk membuka struk, produk, atau pembelian terkait.",
      ],
      note: "Yang ditandai merah adalah aksi yang paling perlu diperiksa: batal, refund, ubah harga, penyesuaian stok, dan kas manual. Catatan ini tidak bisa diubah atau dihapus dari aplikasi.",
      link: { href: "/settings#aktivitas", label: "Buka Log Aktivitas" },
      when: canOpenSettings,
    },
  ];
  return guides.filter((g) => !g.when || g.when(ctx));
}

export function faqsFor(ctx: HelpContext): HelpFaq[] {
  const manager = isManager(ctx);
  const preorders = !!ctx.settings?.enable_preorders;
  const faqs: HelpFaq[] = [
    ...(preorders
      ? [
          {
            id: "faq-pesanan-stok",
            topic: "pesanan" as const,
            question: "Kapan stok bahan untuk pesanan dipotong?",
            answer:
              "Saat pesanan diselesaikan (Selesaikan & lunasi), bukan saat dicatat — jadi stok di menu Stok tetap sesuai barang yang ada sampai hari masak. Kebutuhan bahan pesanan mendatang bisa dilihat di tab Kebutuhan bahan.",
            link: { href: "/preorders?tab=needs", label: "Buka Kebutuhan bahan" },
          },
          {
            id: "faq-pesanan-batal",
            topic: "pesanan" as const,
            question: "Pesanan batal padahal DP sudah dibayar.",
            answer:
              "Tekan Batalkan pesanan di detail pesanan (butuh izin void). DP dicatat dikembalikan: DP tunai otomatis keluar dari laci shift yang sedang buka, DP transfer dikembalikan di luar aplikasi. Bila DP tidak dikembalikan (hangus), ubah isi pesanan menjadi biaya pembatalan senilai DP lalu selesaikan pesanannya.",
          },
          {
            id: "faq-pesanan-laci",
            topic: "pesanan" as const,
            question: "DP tunai tidak muncul di Penjualan tunai laci.",
            answer:
              "DP tercatat sebagai Kas Masuk di shift saat DP diterima, sedangkan penjualannya baru masuk laporan saat pesanan diselesaikan. Jadi saldo laci tetap cocok walau DP dan pelunasan terjadi di shift berbeda.",
            link: { href: "/cashdrawer", label: "Buka Kas & Laci" },
          },
        ]
      : []),
    {
      id: "faq-laci",
      topic: "kas",
      question: "Laci belum dibuka — apakah tetap bisa berjualan?",
      answer:
        "Bisa, tetapi uang tunainya tidak tercatat ke laci sehingga hitungan kas tidak cocok. Buka shift lebih dulu sebelum menerima tunai.",
      link: { href: "/cashdrawer", label: "Buka shift" },
    },
    {
      id: "faq-laci-sudah",
      topic: "kas",
      question: "Muncul “Sudah ada laci yang terbuka di outlet ini”.",
      answer:
        "Satu outlet hanya punya satu shift yang berjalan. Pastikan outlet aktif benar, atau tutup dulu shift yang sedang berjalan.",
      link: { href: "/cashdrawer", label: "Lihat shift berjalan" },
    },
    {
      id: "faq-tombol-batal",
      topic: "jual",
      question: "Tombol Batalkan atau Refund tidak muncul.",
      answer: manager
        ? "Batalkan hanya untuk transaksi selesai yang belum direfund. Refund tidak tersedia bila transaksi sudah dibatalkan atau sudah direfund penuh. Karyawan juga butuh izin void atau refund."
        : "Anda butuh izin void atau refund dari pemilik. Selain itu, transaksi yang sudah dibatalkan atau direfund penuh tidak bisa dikoreksi lagi.",
    },
    {
      id: "faq-batal-ditolak",
      topic: "jual",
      question: "Pembatalan transaksi ditolak.",
      answer:
        "Pembatalan ditolak bila shift laci transaksi itu sudah ditutup (atau transaksi tanpa shift sudah lewat hari), kasbonnya sudah dicicil, komisinya sudah dibayar, atau transaksinya tercantum di faktur. Gunakan Refund, atau ikuti petunjuk pada pesan yang muncul.",
      link: { href: "/history", label: "Buka Riwayat" },
    },
    {
      id: "faq-refund-tunai",
      topic: "jual",
      question: "Muncul “Buka shift laci dulu untuk refund tunai”.",
      answer: "Uang refund tunai keluar dari laci, jadi outlet itu harus punya shift yang sedang berjalan.",
      link: { href: "/cashdrawer", label: "Buka shift" },
    },
    {
      id: "faq-voucher",
      topic: "jual",
      question: "Voucher tidak bisa dipakai.",
      answer:
        "Baca pesan di jendela voucher: kode tidak ditemukan, voucher tidak aktif, belum berlaku, kedaluwarsa, batas pemakaian habis, belanja belum mencapai minimal, pelanggan belum dipilih (untuk voucher berbatas per pelanggan), atau pelanggan ini sudah mencapai batasnya.",
    },
    {
      id: "faq-habis",
      topic: "jual",
      question: "Produk tertulis “Habis” dan tidak bisa dipilih.",
      answer: manager
        ? "Stoknya di outlet aktif nol. Pastikan outlet benar, lalu tambah stok di menu Stok atau catat penerimaan dari PO."
        : "Stoknya di outlet aktif nol. Pastikan outlet benar, lalu minta manajer menambah stok atau mencatat barang datang.",
      link: manager ? { href: "/stock", label: "Buka Stok" } : undefined,
    },
    {
      id: "faq-barcode",
      topic: "jual",
      question: "Barcode discan tetapi produk tidak ditemukan.",
      answer: manager
        ? "Samakan barcode atau SKU di data produk (varian punya barcode sendiri) dan pastikan produknya aktif. Sementara itu cari lewat nama."
        : "Cari lewat nama produk, lalu beri tahu manajer supaya barcode di data produk diperbaiki.",
      link: manager ? { href: "/catalog", label: "Buka Produk" } : undefined,
    },
    {
      id: "faq-kasbon",
      topic: "pelanggan",
      question: "Kasbon ditolak atau tidak bisa dipilih.",
      answer:
        "Pilih pelanggannya lebih dulu. Total utang pelanggan, termasuk transaksi ini, tidak boleh melebihi limit kasbonnya — limit kosong berarti belum boleh kasbon.",
      link: manager ? { href: "/customers", label: "Atur limit pelanggan" } : undefined,
      when: feature("enable_kasbon"),
    },
    {
      id: "faq-menu",
      topic: "pengaturan",
      question: "Ada menu yang tidak muncul.",
      answer:
        "Menu mengikuti peran akun dan fitur yang dinyalakan. Terima Barang butuh izin khusus; Booking dan Komisi butuh fiturnya aktif." +
        (canOpenSettings(ctx) ? " Atur keduanya di Pengaturan." : " Minta pemilik mengaturnya."),
      link: canOpenSettings(ctx) ? { href: "/settings#pengguna", label: "Atur peran & izin" } : undefined,
    },
    {
      id: "faq-pin",
      topic: "pengaturan",
      question: "Tidak bisa masuk dengan PIN.",
      answer:
        "Login PIN hanya ada di perangkat yang pernah dipakai masuk dengan email; perangkat yang lama tidak dipakai (6 bulan) atau diminta server perlu masuk dengan email sekali lagi. Setelah 5 kali salah, login PIN usaha ini dikunci 5 menit — masuk dengan email dan password tetap bisa. PIN diatur pemilik di Pengaturan → Pengguna & Izin.",
    },
    {
      id: "faq-ganti-password",
      topic: "pengaturan",
      question: "Bagaimana mengganti password saya sendiri?",
      answer:
        "Buka menu akun di kanan atas, pilih Ganti password, lalu isi password lama dan password baru (minimal 8 karakter). Perangkat lain yang memakai akun Anda akan diminta masuk lagi.",
    },
    {
      id: "faq-password",
      topic: "pengaturan",
      question: "Karyawan lupa password.",
      answer:
        "Buka Pengaturan → Pengguna & Izin, ubah akunnya, lalu isi password baru. Untuk akun sendiri, pakai menu akun → Ganti password.",
      link: { href: "/settings#pengguna", label: "Buka Pengguna & Izin" },
      when: canOpenSettings,
    },
    {
      id: "faq-outlet",
      topic: "pengaturan",
      question: "Outlet tidak bisa dinonaktifkan.",
      answer:
        "Tutup dulu shift laci yang masih buka dan selesaikan order yang ditahan di outlet itu. Minimal satu outlet harus tetap aktif.",
      link: { href: "/settings#outlet", label: "Buka Outlet" },
      when: canOpenSettings,
    },
    {
      id: "faq-po",
      topic: "pembelian",
      question: "Purchase order tidak bisa dibatalkan.",
      answer:
        "PO yang sudah dibayar harus dibatalkan pembayarannya lebih dulu. PO yang barangnya sudah diterima tidak bisa dibatalkan — gunakan Retur atau Tutup PO.",
      link: { href: "/purchases", label: "Buka Pembelian" },
      when: isManager,
    },
  ];
  return faqs.filter((f) => !f.when || f.when(ctx));
}

export function shortcutsFor(ctx: HelpContext): ShortcutGroup[] {
  return [
    {
      id: "kasir",
      title: "Kasir",
      items: [
        { keys: ["/"], action: "Cari produk" },
        { keys: ["Enter"], action: "Tambahkan produk dari barcode, SKU, atau satu hasil pencarian" },
        { keys: ["F5"], action: "Masukkan kode voucher" },
        { keys: ["F6"], action: "Lihat pajak & biaya aktif (tekan lagi untuk menutup)" },
        { keys: ["F8"], action: "Tahan order untuk dilanjutkan nanti" },
        { keys: ["F9"], action: "Buka pembayaran" },
      ],
    },
    {
      id: "bayar",
      title: "Jendela pembayaran",
      items: [
        { keys: ["F9"], action: "Simpan pembayaran" },
        { keys: ["F5"], action: "Masukkan kode voucher" },
      ],
    },
    {
      id: "order",
      title: `${heldMenu(ctx)} — detail order`,
      items: [{ keys: ["F9"], action: "Bayar order yang dibuka" }],
    },
    {
      id: "umum",
      title: "Di mana saja",
      items: [
        { keys: ["/"], action: "Cari di halaman daftar (Riwayat, Produk, Stok, Pelanggan, dan lainnya)" },
        { keys: ["["], action: "Ciutkan atau lebarkan menu samping" },
        { keys: ["Esc"], action: "Tutup jendela yang terbuka atau kosongkan pencarian" },
      ],
    },
  ];
}

/** Semua kata pencarian harus ada di teks (tanpa membedakan huruf besar-kecil). */
export function matchesQuery(query: string, ...parts: Array<string | string[] | undefined>): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = parts.flat().filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}

const PATH_TOPICS: Array<[string, TopicId]> = [
  ["/dashboard", "laporan"],
  ["/transactions", "jual"],
  ["/tables", "jual"],
  ["/history", "jual"],
  ["/receipt", "jual"],
  ["/cashdrawer", "kas"],
  ["/catalog", "stok"],
  ["/stock", "stok"],
  ["/purchases", "pembelian"],
  ["/receiving", "pembelian"],
  ["/customers", "pelanggan"],
  ["/promotions", "promo"],
  ["/bookings", "booking"],
  ["/preorders", "pesanan"],
  ["/invoices", "faktur"],
  ["/reports", "laporan"],
  ["/expenses", "laporan"],
  ["/settings", "pengaturan"],
];

/** Alamat Bantuan yang langsung membuka topik halaman yang sedang dipakai. */
export function helpHrefFor(pathname: string): string {
  const found = PATH_TOPICS.find(([prefix]) => pathname.startsWith(prefix));
  return found ? `/help?topik=${found[1]}` : "/help";
}
