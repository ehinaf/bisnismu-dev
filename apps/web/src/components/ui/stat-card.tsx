import { cn } from "@/lib/utils";

// Kartu angka ringkas (pola Stripe): label kecil, angka besar, satu baris
// konteks di bawahnya. Tanpa ikon hiasan; warna hanya untuk makna.
export function StatCard({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: string;
  /** Konteks singkat, mis. "Rata-rata Rp 25.000 per transaksi". */
  hint?: string;
  accent?: "positive" | "negative";
}) {
  return (
    <div className="flex flex-col rounded-lg border border-border bg-card px-4 py-3.5">
      <span className="text-[13px] font-medium text-muted-foreground">{label}</span>
      <p
        className={cn(
          "mt-1.5 truncate text-xl font-semibold tracking-tight sm:text-2xl",
          accent === "positive" && "text-success",
          accent === "negative" && "text-destructive",
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
