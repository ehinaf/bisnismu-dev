import { formatCurrency } from "@/lib/format";

/** Angka ringkas di atas daftar: total diskon yang sudah diberikan. */
export function GivenTotal({ label, total, note }: { label: string; total: number; note: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-2xl border border-border bg-card px-4 py-3">
      <span className="text-sm font-medium text-muted-foreground">{label}</span>
      <span className="text-xl font-semibold tracking-tight tabular-nums">{formatCurrency(total)}</span>
      <span className="text-xs text-muted-foreground">{note}</span>
    </div>
  );
}
