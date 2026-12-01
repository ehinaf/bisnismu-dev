import { cn } from "@/lib/utils";

/*
 * Logo BisnisMu (konsep "huruf awal"): huruf B geometris + titik "tumbuh".
 * Geometri sama dengan public/brand/logo.svg, tetapi warnanya mengikuti tema
 * usaha (bg-primary) supaya serasi dengan Warna Tema pilihan pemilik.
 * Ikon statis (favicon, ikon aplikasi, halaman offline) tetap biru #1D4FD7.
 */
const STEM = "M164 116H220V396H164A14 14 0 0 1 150 382V130A14 14 0 0 1 164 116Z";
const UPPER = "M219 116H243.1A77.5 77.5 0 0 1 243.1 271H219ZM219 162H243.1A31.5 31.5 0 0 1 243.1 225H219Z";
const LOWER = "M219 225H253.9A85.5 85.5 0 0 1 253.9 396H219ZM219 271H253.9A39.5 39.5 0 0 1 253.9 350H219Z";

export function BrandMark({
  className,
  inverted = false,
}: {
  className?: string;
  /** Untuk latar berwarna primary (panel halaman masuk): kotak putih, huruf berwarna. */
  inverted?: boolean;
}) {
  const tile = inverted ? "fill-primary-foreground dark:fill-primary" : "fill-primary";
  const glyph = inverted ? "fill-primary dark:fill-primary-foreground" : "fill-primary-foreground";
  return (
    <svg viewBox="0 0 512 512" aria-hidden className={cn("shrink-0", className)}>
      <rect width="512" height="512" rx="116" className={tile} />
      <g transform="translate(-20 0)" className={glyph}>
        <path d={STEM} />
        <path fillRule="evenodd" d={UPPER} />
        <path fillRule="evenodd" d={LOWER} />
        <rect x="352" y="108" width="54" height="54" rx="16" opacity="0.6" />
      </g>
    </svg>
  );
}
