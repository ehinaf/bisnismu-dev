"use client";

import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/** Input bilangan bulat kecil dengan tombol − / + (mis. jumlah pilihan maksimal). */
export function NumberStepper({
  id,
  value,
  min,
  max,
  onChange,
  label,
  className,
}: {
  id: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  /** Label aksesibel tombol, mis. "maksimal pilihan". */
  label: string;
  className?: string;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const button =
    "flex h-10 w-10 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
  return (
    <div className={cn("inline-flex h-10 items-stretch overflow-hidden rounded-md border border-input bg-card", className)}>
      <button type="button" className={button} aria-label={`Kurangi ${label}`} disabled={value <= min} onClick={() => onChange(clamp(value - 1))}>
        <Minus className="h-4 w-4" />
      </button>
      <input
        id={id}
        inputMode="numeric"
        className="w-12 border-x border-input bg-transparent text-center text-sm font-semibold tabular-nums focus-visible:outline-none"
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value.replace(/\D/g, ""));
          if (Number.isFinite(n) && e.target.value !== "") onChange(clamp(n));
        }}
      />
      <button type="button" className={button} aria-label={`Tambah ${label}`} disabled={value >= max} onClick={() => onChange(clamp(value + 1))}>
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
