"use client";

import { AlertTriangle, CircleCheck } from "lucide-react";
import { ServedBySelect } from "@/components/pos/served-by-select";
import { useCartStore } from "@/lib/stores/cart-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { cn } from "@/lib/utils";

export interface StaffLine {
  key: string;
  name: string;
  detail?: string | null;
  served_by: string | null;
}

/**
 * Layanan berkomisi tanpa pengerja tidak menghasilkan komisi — diingatkan
 * sebelum disimpan, dan bisa dipilih langsung di sini. Tidak menghalangi bayar.
 */
export function StaffAssignmentNotice({
  lines,
  onChange,
}: {
  lines: StaffLine[];
  onChange: (key: string, staffId: string | null) => void;
}) {
  const enabled = !!useBusinessSettings()?.enable_commission;
  if (!enabled || lines.length === 0) return null;
  const missing = lines.filter((line) => !line.served_by).length;

  return (
    <section
      aria-label="Pengerja layanan"
      className={cn(
        "flex flex-col gap-2 rounded-xl border px-4 py-3",
        missing > 0 ? "border-warning/25 bg-warning/10" : "border-border",
      )}
    >
      <p className={cn("flex items-start gap-2 text-sm font-medium", missing > 0 ? "text-warning" : "text-muted-foreground")}>
        {missing > 0 ? (
          <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
        ) : (
          <CircleCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-success" />
        )}
        {missing > 0
          ? `${missing} layanan belum dipilih pengerjanya — komisinya tidak akan tercatat.`
          : "Pengerja sudah dipilih untuk semua layanan."}
      </p>
      <ul className="flex flex-col">
        {lines.map((line) => (
          <li key={line.key} className="grid grid-cols-2 items-center gap-2">
            <span className="min-w-0 truncate text-sm">
              {line.name}
              {line.detail ? ` · ${line.detail}` : ""}
            </span>
            <ServedBySelect itemName={line.name} value={line.served_by} onChange={(staffId) => onChange(line.key, staffId)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Versi kasir: baris keranjang berkomisi yang belum punya pengerja. */
export function UnassignedStaffNotice() {
  const items = useCartStore((s) => s.items);
  const setServedBy = useCartStore((s) => s.setServedBy);
  const lines = items
    .filter((line) => line.commissionable && !line.served_by)
    .map((line) => ({ key: line.line_key, name: line.name, detail: line.options_label, served_by: null }));
  return <StaffAssignmentNotice lines={lines} onChange={setServedBy} />;
}
