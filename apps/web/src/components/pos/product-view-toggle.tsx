"use client";

import { LayoutGrid, List } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import { useProductView, type ProductView } from "@/lib/hooks/use-product-view";
import { cn } from "@/lib/utils";

const OPTIONS: { value: ProductView; label: string; icon: typeof LayoutGrid }[] = [
  { value: "grid", label: "Tampilan kotak", icon: LayoutGrid },
  { value: "list", label: "Tampilan daftar", icon: List },
];

/**
 * Pilihan tampilan katalog: kotak (kartu bergambar) atau daftar (baris ringkas).
 * Pilihan disimpan per perangkat dan berlaku di semua katalog produk.
 * Ponsel: satu tombol yang menukar tampilan (hemat tempat di samping kolom cari);
 * sm ke atas: dua tombol bersebelahan supaya pilihan aktif langsung terlihat.
 */
export function ProductViewToggle({ size = "md", className }: { size?: "sm" | "md"; className?: string }) {
  const [view, setView] = useProductView();
  const height = size === "md" ? "h-11" : "h-10";
  const next = OPTIONS.find((o) => o.value !== view)!;
  const NextIcon = next.icon;

  return (
    <div className={cn("flex shrink-0", className)}>
      {/* Ponsel */}
      <Tooltip content={next.label} side="bottom" className="sm:hidden">
        <button
          type="button"
          onClick={() => setView(next.value)}
          aria-label={`Ganti ke ${next.label.toLowerCase()}`}
          className={cn(
            height,
            "flex w-10 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
          )}
        >
          <NextIcon className="h-4 w-4" />
        </button>
      </Tooltip>

      {/* sm+ */}
      <div
        role="radiogroup"
        aria-label="Tampilan produk"
        // Pola radio: panah kiri/kanan menukar pilihan (hanya pilihan aktif yang bisa di-Tab).
        onKeyDown={(e) => {
          if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
          e.preventDefault();
          setView(next.value);
          const group = e.currentTarget;
          requestAnimationFrame(() => group.querySelector<HTMLElement>("[aria-checked=true]")?.focus());
        }}
        className={cn(height, "hidden items-center gap-0.5 rounded-xl border border-border bg-muted/50 p-0.5 sm:flex")}
      >
        {OPTIONS.map(({ value, label, icon: Icon }) => {
          const active = view === value;
          return (
            <Tooltip key={value} content={label} side="bottom" className="h-full">
              <button
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={label}
                tabIndex={active ? 0 : -1}
                onClick={() => setView(value)}
                className={cn(
                  "flex h-full w-9 items-center justify-center rounded-[10px] transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
              </button>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}
