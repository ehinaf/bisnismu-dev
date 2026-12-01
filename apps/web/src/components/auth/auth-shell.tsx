import { BarChart3, Boxes, Calculator } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

const POINTS = [
  {
    icon: Calculator,
    title: "Kasir cepat",
    text: "Scan barcode, bayar tunai atau QRIS, tahan order, dan kirim struk lewat WhatsApp.",
  },
  {
    icon: Boxes,
    title: "Stok ikut bergerak",
    text: "Stok berkurang saat terjual dan bertambah saat barang dari supplier diterima.",
  },
  {
    icon: BarChart3,
    title: "Tahu untung harian",
    text: "Laporan penjualan, laba rugi, dan utang supplier per outlet.",
  },
];

// Kerangka halaman masuk/daftar: latar biru aplikasi, panel penjelasan di desktop,
// satu kartu berisi judul + form, tautan alternatif di bawah kartu.
export function AuthShell({
  title,
  description,
  children,
  footer,
  notice,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Pemberitahuan di atas kartu, mis. "Sesi Anda berakhir". */
  notice?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen">
      {/* Mode gelap: panel ikut gelap (biru terang dengan teks gelap terlalu menyilaukan). */}
      <aside className="hidden w-[26rem] shrink-0 flex-col justify-between bg-primary p-10 text-primary-foreground dark:border-r dark:border-border dark:bg-card dark:text-foreground lg:flex xl:w-[32rem] xl:p-12">
        <Brand inverted />
        <div className="flex flex-col gap-8">
          <p className="text-2xl font-semibold leading-snug tracking-tight xl:text-3xl">
            Kasir, stok, dan laporan usaha Anda dalam satu tempat.
          </p>
          <ul className="flex flex-col gap-5">
            {POINTS.map(({ icon: Icon, title: label, text }) => (
              <li key={label} className="flex gap-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-foreground/15 dark:bg-primary/15 dark:text-primary">
                  <Icon aria-hidden className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="block text-sm text-primary-foreground/80 dark:text-muted-foreground">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-primary-foreground/70 dark:text-muted-foreground">POS untuk toko, warung, kafe, dan usaha jasa di Indonesia.</p>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col px-4">
        <div className="flex justify-end pt-3 sm:pt-4">
          <ThemeToggle className="rounded-full border border-border bg-card shadow-sm" />
        </div>
        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center pb-10 pt-2">
          <div className="mb-6 lg:hidden">
            <Brand />
          </div>
          {notice && <div className="mb-4">{notice}</div>}
          <div className="rounded-2xl border border-border bg-card shadow-sm">
            <div className="flex flex-col gap-6 p-6 sm:p-8">
              <div className="flex flex-col gap-1">
                <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
                {description && <p className="text-sm text-muted-foreground">{description}</p>}
              </div>
              {children}
            </div>
          </div>
          {footer && <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

function Brand({ inverted = false }: { inverted?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={
          inverted
            ? "flex h-9 w-9 items-center justify-center rounded-lg bg-primary-foreground text-sm font-bold text-primary dark:bg-primary dark:text-primary-foreground"
            : "flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground"
        }
      >
        B
      </span>
      <span className="text-base font-semibold tracking-tight">BisnisMu</span>
    </div>
  );
}

/** Pemberitahuan netral di atas kartu (sesi habis, baru keluar). */
export function AuthNotice({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "success" }) {
  return (
    <p
      role="status"
      className={
        tone === "success"
          ? "rounded-xl border border-success/30 bg-card px-4 py-3 text-sm text-success"
          : "rounded-xl border border-info/30 bg-card px-4 py-3 text-sm text-info"
      }
    >
      {children}
    </p>
  );
}
