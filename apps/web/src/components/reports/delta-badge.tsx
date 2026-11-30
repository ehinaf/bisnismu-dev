import { ArrowDown, ArrowUp } from "lucide-react";
import type { Delta } from "@/lib/reports";
import { cn } from "@/lib/utils";

const TONE = { positive: "text-success", negative: "text-destructive", neutral: "text-muted-foreground" } as const;

// Naik/turun selalu panah + teks, bukan warna saja.
export function DeltaBadge({ delta, className }: { delta: Delta; className?: string }) {
  const Icon = delta.direction === "up" ? ArrowUp : delta.direction === "down" ? ArrowDown : null;
  return (
    <span
      className={cn("inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums", TONE[delta.tone], className)}
    >
      {Icon && <Icon aria-hidden className="h-3 w-3" />}
      {delta.direction !== "same" && <span className="sr-only">{delta.direction === "up" ? "Naik " : "Turun "}</span>}
      {delta.text}
    </span>
  );
}
