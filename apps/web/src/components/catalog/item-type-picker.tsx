"use client";

import { Boxes, ConciergeBell, Package, Wheat, type LucideIcon } from "lucide-react";
import type { ItemType } from "@/lib/types";
import { cn } from "@/lib/utils";

export const ITEM_TYPE_CHOICES: Array<{
  value: ItemType;
  label: string;
  description: string;
  example: string;
  icon: LucideIcon;
}> = [
  {
    value: "product",
    label: "Barang",
    description: "Punya stok yang berkurang setiap terjual.",
    example: "Sabun, kopi sachet, kaos, es teh",
    icon: Package,
  },
  {
    value: "service",
    label: "Jasa",
    description: "Tanpa stok. Bisa dijadwalkan di Booking.",
    example: "Potong rambut, cuci kiloan, servis AC",
    icon: ConciergeBell,
  },
  {
    value: "bundle",
    label: "Paket",
    description: "Gabungan beberapa produk dengan satu harga.",
    example: "Paket Hemat, Paket Sarapan",
    icon: Boxes,
  },
  {
    value: "ingredient",
    label: "Bahan baku",
    description: "Dipakai di resep produk lain. Harga jual boleh kosong.",
    example: "Gula, susu, biji kopi, deterjen",
    icon: Wheat,
  },
];

/** Pilihan jenis produk sebagai kartu besar (radio asli → panah & Tab tetap jalan). */
export function ItemTypePicker({
  value,
  onChange,
  onConfirm,
  compact = false,
}: {
  value: ItemType;
  onChange: (value: ItemType) => void;
  /** Klik ganda / Enter pada kartu = pilih lalu lanjut. */
  onConfirm?: () => void;
  /** Versi ringkas (satu baris per pilihan) untuk mengganti jenis di mode ubah. */
  compact?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Jenis produk" className={cn("grid gap-3", compact ? "grid-cols-2 sm:grid-cols-4" : "sm:grid-cols-2")}>
      {ITEM_TYPE_CHOICES.map((choice) => {
        const Icon = choice.icon;
        const selected = choice.value === value;
        return (
          <label
            key={choice.value}
            onDoubleClick={onConfirm}
            className={cn(
              "relative flex cursor-pointer gap-3 rounded-2xl border bg-card transition-colors",
              "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background",
              compact ? "items-center p-3" : "items-start p-4",
              selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:border-primary/50",
            )}
          >
            <input
              type="radio"
              name="item_type"
              value={choice.value}
              checked={selected}
              onChange={() => onChange(choice.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && onConfirm) {
                  e.preventDefault();
                  onConfirm();
                }
              }}
              className="sr-only"
            />
            <Icon aria-hidden className={cn("h-5 w-5 shrink-0", !compact && "mt-0.5", selected ? "text-primary" : "text-muted-foreground")} />
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{choice.label}</span>
              {!compact && (
                <>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{choice.description}</span>
                  <span className="mt-1.5 block text-xs text-muted-foreground/80">Contoh: {choice.example}</span>
                </>
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
}
