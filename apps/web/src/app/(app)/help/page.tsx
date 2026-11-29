import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Kbd } from "@/components/ui/kbd";
import { PageHeader } from "@/components/ui/page-header";
import { Page } from "@/components/ui/page";

const SHORTCUTS: Array<{ group: string; items: Array<{ keys: string[]; action: string }> }> = [
  {
    group: "Kasir",
    items: [
      { keys: ["/"], action: "Cari produk" },
      { keys: ["Enter"], action: "Tambahkan produk dari barcode, SKU, atau satu hasil pencarian" },
      { keys: ["F5"], action: "Masukkan kode voucher" },
      { keys: ["F6"], action: "Lihat pajak & biaya aktif (tekan lagi untuk menutup)" },
      { keys: ["F8"], action: "Tahan order untuk dilanjutkan nanti" },
      { keys: ["F9"], action: "Buka pembayaran, lalu tekan lagi untuk menyimpan" },
    ],
  },
  {
    group: "Di mana saja",
    items: [
      { keys: ["/"], action: "Cari di halaman daftar (Riwayat, Produk, Stok, Pelanggan, dan lainnya)" },
      { keys: ["["], action: "Ciutkan atau lebarkan menu samping" },
      { keys: ["Esc"], action: "Tutup jendela yang terbuka atau kosongkan pencarian" },
    ],
  },
];

const GUIDES: Array<{ title: string; steps: string; href: string; link: string }> = [
  {
    title: "Mulai berjualan",
    steps: "Buka shift dan isi uang awal laci sebelum menerima pembayaran tunai.",
    href: "/cashdrawer",
    link: "Kas & Laci",
  },
  {
    title: "Menjual & menerima bayar",
    steps: "Pilih produk, tekan Bayar, pilih metode, lalu Simpan. Struk bisa dicetak atau dikirim lewat WhatsApp.",
    href: "/transactions",
    link: "Kasir",
  },
  {
    title: "Bayar belakangan",
    steps: "Tahan order atau simpan ke meja, tambah pesanan kapan saja, lalu bayar saat pelanggan selesai.",
    href: "/tables",
    link: "Order ditahan",
  },
  {
    title: "Salah input atau retur",
    steps: "Buka transaksinya di Riwayat, lalu pilih Batalkan atau Refund. Keduanya tercatat dan butuh izin.",
    href: "/history",
    link: "Riwayat",
  },
  {
    title: "Barang datang",
    steps: "Catat penerimaan dari purchase order, atau tambah stok langsung di menu Stok.",
    href: "/stock",
    link: "Stok",
  },
  {
    title: "Tutup toko",
    steps: "Hitung uang di laci, tutup shift, dan periksa selisihnya.",
    href: "/cashdrawer",
    link: "Kas & Laci",
  },
];

export default function HelpPage() {
  return (
    <Page width="full">
      <PageHeader title="Bantuan" description="Alur harian dan pintasan keyboard" />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_28rem]">
        <section aria-labelledby="guides" className="flex flex-col gap-3">
          <h2 id="guides" className="text-base font-semibold">
            Alur harian
          </h2>
          <ol className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-3">
            {GUIDES.map((guide, i) => (
              <li key={guide.title}>
                <Link
                  href={guide.href}
                  className="flex h-full flex-col gap-2 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                      {i + 1}
                    </span>
                    <span className="text-sm font-semibold">{guide.title}</span>
                  </span>
                  <span className="flex-1 text-sm text-muted-foreground">{guide.steps}</span>
                  <span className="inline-flex items-center gap-0.5 text-sm font-medium text-primary">
                    {guide.link} <ChevronRight aria-hidden className="h-4 w-4" />
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="shortcuts" className="rounded-2xl border border-border bg-card">
          <h2 id="shortcuts" className="border-b border-border px-4 py-3 text-base font-semibold">
            Pintasan keyboard
          </h2>
          {SHORTCUTS.map(({ group, items }) => (
            <div key={group}>
              <h3 className="border-b border-border bg-muted/30 px-4 py-2 text-xs font-medium text-muted-foreground">
                {group}
              </h3>
              <dl className="divide-y divide-border border-b border-border last:border-0">
                {items.map((item) => (
                  <div key={item.action} className="flex items-center justify-between gap-4 px-4 py-2.5">
                    <dd className="order-1 text-sm">{item.action}</dd>
                    <dt className="order-2 flex shrink-0 gap-1">
                      {item.keys.map((key) => (
                        <Kbd key={key}>{key}</Kbd>
                      ))}
                    </dt>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </section>
      </div>
    </Page>
  );
}
