import { cn } from "@/lib/utils";
import type { BookingSummary } from "@/lib/types";

export type SummaryKey = keyof BookingSummary;

const ITEMS: Array<{ key: SummaryKey; label: string; tone?: string }> = [
  { key: "today", label: "Jadwal hari ini" },
  { key: "pending", label: "Menunggu konfirmasi", tone: "text-warning" },
  { key: "late", label: "Terlambat", tone: "text-destructive" },
  { key: "unpaid", label: "Selesai, belum dibayar", tone: "text-primary" },
];

// Ringkasan satu baris: angkanya dari seluruh jadwal outlet (bukan periode yang
// sedang dipilih), dan tiap angka sekaligus pintasan ke daftarnya.
export function BookingSummaryStrip({
  summary,
  active,
  onSelect,
}: {
  summary: BookingSummary;
  active: SummaryKey | null;
  onSelect: (key: SummaryKey) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Ringkasan jadwal"
      className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border lg:grid-cols-4"
    >
      {ITEMS.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-pressed={active === item.key}
          onClick={() => onSelect(item.key)}
          className={cn(
            "flex min-w-0 items-center gap-2.5 bg-card px-3.5 py-2.5 text-left transition-colors hover:bg-muted/60",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            active === item.key && "bg-[linear-gradient(hsl(var(--primary)/0.08),hsl(var(--primary)/0.08))]",
          )}
        >
          <span
            className={cn(
              "text-xl font-semibold tabular-nums",
              summary[item.key] === 0 ? "text-muted-foreground" : item.tone,
            )}
          >
            {summary[item.key]}
          </span>
          <span className="min-w-0 text-xs leading-tight text-muted-foreground sm:text-sm">{item.label}</span>
        </button>
      ))}
    </div>
  );
}
