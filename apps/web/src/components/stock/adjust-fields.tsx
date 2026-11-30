"use client";

import { forwardRef } from "react";
import { Equal, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

// Bagian yang dipakai bersama dialog Sesuaikan Stok dan penyesuaian massal.

// "in"/"out" mengirim delta (dihitung server di bawah kunci baris — penjualan
// yang terjadi bersamaan tidak tertimpa); "count" mengirim jumlah akhir hasil hitung.
export type StockMode = "in" | "out" | "count";

export const OTHER_REASON = "Lainnya";
const CUSTOMER_RETURN = "Retur dari pembeli";
/** Barang keluar dengan alasan ini dicatat sebagai pergerakan "waste", bukan penyesuaian. */
const WASTE_REASONS = ["Rusak", "Kedaluwarsa"];

export const STOCK_MODES = [
  {
    value: "in" as StockMode,
    label: "Barang masuk",
    icon: Plus,
    field: "Jumlah masuk",
    reasons: ["Stok awal", "Bonus pemasok", "Produksi sendiri", CUSTOMER_RETURN, OTHER_REASON],
  },
  {
    value: "out" as StockMode,
    label: "Barang keluar",
    icon: Minus,
    field: "Jumlah keluar",
    reasons: ["Rusak", "Kedaluwarsa", "Hilang", "Dipakai sendiri", OTHER_REASON],
  },
  {
    value: "count" as StockMode,
    label: "Hitung ulang",
    icon: Equal,
    field: "Jumlah hasil hitung",
    reasons: ["Hasil hitung fisik", "Stok awal", "Koreksi salah input", OTHER_REASON],
  },
];

export const isWasteReason = (mode: StockMode, reason: string | null) =>
  mode === "out" && reason !== null && WASTE_REASONS.includes(reason);

/** Teks alasan yang disimpan: "Alasan — catatan"; untuk "Lainnya" hanya catatannya. */
export function reasonText(reason: string, note: string) {
  const detail = note.trim();
  if (reason === OTHER_REASON) return detail;
  return detail ? `${reason} — ${detail}` : reason;
}

export function ModeSwitch({ value, onChange }: { value: StockMode; onChange: (mode: StockMode) => void }) {
  return (
    <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Jenis penyesuaian">
      {STOCK_MODES.map((m) => (
        <button
          key={m.value}
          type="button"
          aria-pressed={value === m.value}
          onClick={() => onChange(m.value)}
          className={cn(
            "flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-1 text-center text-sm font-medium leading-tight transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === m.value ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <m.icon aria-hidden className="hidden h-4 w-4 shrink-0 sm:block" />
          {m.label}
        </button>
      ))}
    </div>
  );
}

/** Chip alasan (tidak pernah terpilih otomatis) beserta peringatan terkait. Ref = grup chip. */
export const ReasonPicker = forwardRef<
  HTMLDivElement,
  { mode: StockMode; value: string | null; error: string | null; onChange: (reason: string) => void }
>(function ReasonPicker({ mode, value, error, onChange }, ref) {
  const { reasons } = STOCK_MODES.find((m) => m.value === mode)!;
  return (
    <div className="flex flex-col gap-2">
      <span id="stock-reason-label" className="text-sm font-medium">
        Alasan
      </span>
      <div ref={ref} className="flex flex-wrap gap-1.5" role="group" aria-labelledby="stock-reason-label">
        {reasons.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={value === r}
            onClick={() => onChange(r)}
            className={cn(
              "h-9 rounded-full border px-3.5 text-sm font-medium transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              value === r
                ? "border-primary bg-primary/10 text-primary"
                : cn("hover:bg-accent", error ? "border-destructive/60" : "border-border"),
            )}
          >
            {r}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
      {isWasteReason(mode, value) && (
        <p className="text-xs text-muted-foreground">Dicatat sebagai barang rusak/terbuang.</p>
      )}
      {value === CUSTOMER_RETURN && (
        <p className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-foreground">
          Pembatalan dan refund sudah mengembalikan stok otomatis. Catat di sini hanya bila barang kembali tanpa lewat
          keduanya.
        </p>
      )}
    </div>
  );
});
