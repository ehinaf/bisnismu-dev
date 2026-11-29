import { cn } from "@/lib/utils";

const WIDTHS = {
  // Tabel & daftar (Produk, Pelanggan, Stok, Riwayat, Laporan, ...).
  wide: "max-w-6xl",
  // Form & halaman baca (Pengaturan, Kas & Laci, struk).
  narrow: "max-w-3xl",
  // Layar operasional berisi kartu (Hold Order, Meja): ikut lebar layar, dibatasi
  // 1600px supaya di monitor ultrawide kartu & tombol Bayar tidak terlalu jauh.
  full: "max-w-[100rem]",
} as const;

// Wadah standar halaman back-office: lebar, padding, dan jarak antarbagian seragam.
export function Page({
  width = "wide",
  className,
  children,
}: {
  width?: keyof typeof WIDTHS;
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("mx-auto flex w-full flex-col gap-6 px-4 py-6 sm:px-6", WIDTHS[width], className)}>{children}</div>;
}
