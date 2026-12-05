"use client";

import { cn } from "@/lib/utils";

/**
 * Pilihan berupa kartu (radio asli → panah & Tab tetap jalan). Dipakai untuk
 * pertanyaan sederhana yang jawabannya perlu penjelasan singkat.
 */
export function ChoiceCards<T extends string>({
  name,
  label,
  value,
  options,
  onChange,
  className,
}: {
  name: string;
  /** Label aksesibel radiogroup. */
  label: string;
  value: T;
  options: Array<{ value: T; label: string; hint?: string }>;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid grid-cols-1 gap-2 sm:grid-cols-2", className)}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <label
            key={option.value}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors",
              "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
              selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border bg-card hover:border-primary/50",
            )}
          >
            <input type="radio" name={name} className="sr-only" checked={selected} onChange={() => onChange(option.value)} />
            <span
              aria-hidden
              className={cn(
                "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2",
                selected ? "border-primary" : "border-muted-foreground/40",
              )}
            >
              {selected && <span className="h-2 w-2 rounded-full bg-primary" />}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium">{option.label}</span>
              {option.hint && <span className="block text-xs text-muted-foreground">{option.hint}</span>}
            </span>
          </label>
        );
      })}
    </div>
  );
}
