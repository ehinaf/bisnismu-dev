"use client";

import { AlertTriangle } from "lucide-react";
import { ServedBySelect } from "@/components/pos/served-by-select";
import { useCartStore } from "@/lib/stores/cart-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";

/**
 * Layanan berkomisi tanpa pengerja tidak menghasilkan komisi — diingatkan
 * sebelum disimpan, dan bisa dipilih langsung di sini. Tidak menghalangi bayar.
 */
export function UnassignedStaffNotice() {
  const enabled = !!useBusinessSettings()?.enable_commission;
  const items = useCartStore((s) => s.items);
  const setServedBy = useCartStore((s) => s.setServedBy);
  const missing = items.filter((line) => line.commissionable && !line.served_by);
  if (!enabled || missing.length === 0) return null;

  return (
    <section
      aria-label="Pengerja belum dipilih"
      className="flex flex-col gap-2 rounded-xl border border-warning/25 bg-warning/10 px-4 py-3"
    >
      <p className="flex items-start gap-2 text-sm font-medium text-warning">
        <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
        {missing.length} layanan belum dipilih pengerjanya — komisinya tidak akan tercatat.
      </p>
      <ul className="flex flex-col">
        {missing.map((line) => (
          <li key={line.line_key} className="grid grid-cols-2 items-center gap-2">
            <span className="min-w-0 truncate text-sm">
              {line.name}
              {line.options_label ? ` · ${line.options_label}` : ""}
            </span>
            <ServedBySelect
              itemName={line.name}
              value={line.served_by}
              onChange={(staffId) => setServedBy(line.line_key, staffId)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
