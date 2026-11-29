import { cn } from "@/lib/utils";

// Placeholder bentuk konten selama data dimuat. Setiap varian meniru tata letak
// aslinya (baris list, tabel, stat card, tile) supaya halaman tidak "melompat"
// saat data tiba. Animasi pulse dimatikan untuk prefers-reduced-motion.

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden className={cn("rounded-md bg-muted motion-safe:animate-pulse", className)} {...props} />;
}

/** Pembungkus aksesibel: diumumkan sekali ke pembaca layar, isi visual disembunyikan. */
export function SkeletonRegion({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

// Lebar judul bervariasi supaya tidak terlihat seperti blok seragam.
const TITLE_WIDTHS = ["w-2/5", "w-1/3", "w-1/2", "w-1/4", "w-2/5", "w-1/3"];
const SUB_WIDTHS = ["w-3/5", "w-1/2", "w-2/5", "w-3/5", "w-1/3", "w-1/2"];
// Sel tabel lebarnya mengikuti isi, jadi persentase akan terlalu pendek — pakai lebar tetap.
const CELL_WIDTHS = ["w-40", "w-32", "w-44", "w-28", "w-36", "w-32"];

/**
 * Baris list (judul + subjudul, opsional ikon kiri & nilai kanan) — pola
 * `<Card><CardContent className="divide-y p-0">` yang dipakai banyak halaman.
 */
export function SkeletonRows({
  rows = 5,
  leading = false,
  trailing = true,
  badge = false,
  className,
}: {
  rows?: number;
  /** Kotak ikon di kiri (mis. metode pembayaran). */
  leading?: boolean;
  /** Angka/aksi di kanan (mis. nominal). */
  trailing?: boolean;
  /** Badge kecil di bawah nilai kanan (mis. status transaksi). */
  badge?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("divide-y divide-border", className)}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          {leading && <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className={cn("h-3.5", TITLE_WIDTHS[i % TITLE_WIDTHS.length])} />
            <Skeleton className={cn("h-3", SUB_WIDTHS[i % SUB_WIDTHS.length])} />
          </div>
          {trailing && (
            <div className="flex flex-col items-end gap-1.5">
              <Skeleton className="h-3.5 w-20" />
              {badge && <Skeleton className="h-4 w-14 rounded-full" />}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export type SkeletonColumn = { label: string; align?: "right"; width?: string };

/**
 * Tabel desktop dengan header asli (kolom tetap terbaca) + baris placeholder;
 * di bawah md jatuh ke {@link SkeletonRows} seperti tampilan mobile halaman.
 */
export function SkeletonTable({
  columns,
  rows = 6,
  actions = false,
}: {
  columns: SkeletonColumn[];
  rows?: number;
  /** Kolom sempit menu ⋯ di ujung kanan. */
  actions?: boolean;
}) {
  return (
    <>
      <table className="hidden w-full text-sm md:table">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            {columns.map((c) => (
              <th key={c.label} className={cn("px-4 py-2.5 font-medium", c.align === "right" && "text-right")}>
                {c.label}
              </th>
            ))}
            {actions && <th className="w-12 px-2 py-2.5" />}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }).map((_, r) => (
            <tr key={r} className="border-b border-border last:border-0">
              {columns.map((c, ci) => (
                <td key={c.label} className="px-4 py-3">
                  <Skeleton
                    className={cn(
                      "h-3.5",
                      c.align === "right" && "ml-auto",
                      c.width ?? (ci === 0 ? CELL_WIDTHS[r % CELL_WIDTHS.length] : "w-16"),
                    )}
                  />
                </td>
              ))}
              {actions && (
                <td className="px-2 py-3">
                  <Skeleton className="mx-auto h-6 w-6" />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <SkeletonRows rows={Math.min(rows, 5)} className="md:hidden" />
    </>
  );
}

/** Deret StatCard — tinggi & padding sama persis dengan komponen aslinya. */
export function SkeletonStatCards({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-3 sm:grid-cols-4", className)}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex flex-col rounded-lg border border-border bg-card px-4 py-3.5">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-2.5 h-7 w-3/4" />
          <Skeleton className="mt-2 h-2.5 w-1/2" />
        </div>
      ))}
    </div>
  );
}

/** Kartu ber-judul berisi tabel ringkas (pola kartu laporan). */
export function SkeletonCard({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("rounded-lg border border-border bg-card", className)}>
      <div className="p-4">
        <Skeleton className="h-4 w-32" />
      </div>
      <div className="flex flex-col gap-3 px-4 pb-4">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center justify-between gap-4">
            <Skeleton className={cn("h-3.5", TITLE_WIDTHS[i % TITLE_WIDTHS.length])} />
            <Skeleton className="h-3.5 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Field form (label + input) untuk kartu pengaturan yang memuat nilai awal. */
export function SkeletonFields({ count = 3, columns = 1 }: { count?: number; columns?: 1 | 2 | 3 }) {
  return (
    <div className={cn("grid gap-4", columns === 2 && "sm:grid-cols-2", columns === 3 && "sm:grid-cols-3")}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-10 w-full" />
        </div>
      ))}
    </div>
  );
}
