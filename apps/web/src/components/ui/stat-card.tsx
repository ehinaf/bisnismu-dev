import { cn } from "@/lib/utils";

// Kartu angka ringkas (pola Stripe): label kecil, angka besar, satu baris
// konteks di bawahnya. Tanpa ikon hiasan; warna hanya untuk makna.
export function StatCard({
  label,
  value,
  hint,
  badge,
  accent,
  onClick,
  active = false,
}: {
  label: string;
  value: string;
  /** Konteks singkat, mis. "Rata-rata Rp 25.000 per transaksi". */
  hint?: string;
  /** Penanda kecil di samping label, mis. perubahan terhadap periode sebelumnya. */
  badge?: React.ReactNode;
  accent?: "positive" | "negative";
  /** Bila diisi, kartu menjadi tombol (mis. memfilter daftar di bawahnya). */
  onClick?: () => void;
  active?: boolean;
}) {
  const Card = onClick ? "button" : "div";
  return (
    <Card
      {...(onClick ? { type: "button" as const, onClick, "aria-pressed": active } : {})}
      className={cn(
        "flex flex-col rounded-lg border border-border bg-card px-3 py-3.5 text-left sm:px-4",
        onClick &&
          "transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active && "border-primary ring-1 ring-primary hover:border-primary",
      )}
    >
      <span className="flex flex-wrap items-center justify-between gap-x-2">
        <span className="text-[13px] font-medium text-muted-foreground">{label}</span>
        {badge}
      </span>
      <span
        className={cn(
          "mt-1.5 block truncate text-[15px] font-semibold tracking-tight min-[360px]:text-lg min-[400px]:text-xl sm:text-2xl",
          accent === "positive" && "text-success",
          accent === "negative" && "text-destructive",
        )}
      >
        {value}
      </span>
      {hint && <span className="mt-1 line-clamp-2 text-xs text-muted-foreground">{hint}</span>}
    </Card>
  );
}
