"use client";

import { useEffect, useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatQuantity, MOVEMENT_LABELS, parseQuantity, quantityToInput, stockStatus, STOCK_STATUS } from "@/lib/stock";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { InventoryRow, StockMovementRow } from "@/lib/types";

const withUnit = (value: number, unit: string | null) => `${formatQuantity(value)}${unit ? ` ${unit}` : ""}`;
const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatQuantity(Math.abs(value))}`;

function StatusBadge({ quantity, reorderLevel }: { quantity: number; reorderLevel: number }) {
  const status = STOCK_STATUS[stockStatus({ quantity_on_hand: String(quantity), reorder_level: String(reorderLevel) })];
  return (
    <Badge variant={status.variant}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {status.label}
    </Badge>
  );
}

/** Status sekarang, plus status sesudahnya bila berubah ("Habis → Aman"). */
function StatusChange({ current, next, reorderLevel }: { current: number; next: number | null; reorderLevel: number }) {
  const key = (q: number) => stockStatus({ quantity_on_hand: String(q), reorder_level: String(reorderLevel) });
  return (
    <span className="flex flex-wrap items-center justify-end gap-1.5">
      <StatusBadge quantity={current} reorderLevel={reorderLevel} />
      {next !== null && key(next) !== key(current) && (
        <>
          <ArrowRight aria-label="menjadi" className="h-3.5 w-3.5 text-muted-foreground" />
          <StatusBadge quantity={next} reorderLevel={reorderLevel} />
        </>
      )}
    </span>
  );
}

interface SummaryProps {
  current: number;
  next: number | null;
  change: number | null;
  reorderLevel: number;
  unit: string | null;
}

/** Ringkasan sebelum → sesudah. `compact` = satu baris untuk layar sempit. */
export function StockSummary({ current, next, change, reorderLevel, unit, compact = false }: SummaryProps & { compact?: boolean }) {
  if (compact) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl bg-muted px-3 py-2.5 text-sm md:hidden">
        <span className="tabular-nums text-muted-foreground">
          Stok <span className="font-semibold text-foreground">{withUnit(current, unit)}</span>
          {next !== null && (
            <>
              {" → "}
              <span className="font-semibold text-foreground">{withUnit(next, unit)}</span>
            </>
          )}
        </span>
        <StatusChange current={current} next={next} reorderLevel={reorderLevel} />
      </div>
    );
  }
  return (
    <dl className="hidden flex-col gap-2 text-sm md:flex">
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-muted-foreground">Sekarang</dt>
        <dd className="font-medium tabular-nums">{withUnit(current, unit)}</dd>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-muted-foreground">Perubahan</dt>
        <dd
          className={cn(
            "font-medium tabular-nums",
            change !== null && change > 0 && "text-success",
            change !== null && change < 0 && "text-destructive",
          )}
        >
          {change === null ? "—" : signed(change)}
        </dd>
      </div>
      <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2">
        <dt className="text-muted-foreground">Menjadi</dt>
        <dd className="text-xl font-semibold tabular-nums">{next === null ? "—" : withUnit(next, unit)}</dd>
      </div>
      <div className="flex items-center justify-between gap-3">
        <dt className="text-muted-foreground">Status</dt>
        <dd>
          <StatusChange current={current} next={next} reorderLevel={reorderLevel} />
        </dd>
      </div>
    </dl>
  );
}

/** Batas minimum disimpan sendiri, terpisah dari perubahan stok. */
export function ReorderLevelEditor({
  row,
  outletId,
  level,
  draft,
  onDraftChange,
  onSaved,
}: {
  row: InventoryRow;
  outletId: string;
  level: number;
  /** null = tidak sedang diubah. */
  draft: string | null;
  onDraftChange: (draft: string | null) => void;
  onSaved: (level: number) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function close() {
    setError(null);
    onDraftChange(null);
  }

  async function save() {
    if (saving || draft === null) return;
    const value = parseQuantity(draft);
    if (Number.isNaN(value)) return setError("Isi angka, contoh: 5 atau 2,5.");
    if (!row.allow_decimal && !Number.isInteger(value)) {
      return setError(`Satuan ${row.unit_symbol ?? "ini"} tidak boleh pecahan.`);
    }
    if (value === level) return close();
    setSaving(true);
    setError(null);
    try {
      await apiClient.patch("/inventory/reorder-level", {
        outlet_id: outletId,
        item_id: row.item_id,
        variant_id: row.variant_id ?? undefined,
        reorder_level: value,
      });
      toast.success(`Batas minimum ${row.item_name} disimpan.`);
      close();
      onSaved(value);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan batas minimum.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="stock-reorder" className="text-muted-foreground">
          Batas minimum
        </label>
        {draft === null && (
          <span className="flex items-center gap-2">
            <span className="font-medium tabular-nums">{withUnit(level, row.unit_symbol)}</span>
            <button
              type="button"
              onClick={() => onDraftChange(quantityToInput(level))}
              aria-label="Ubah batas minimum"
              className="rounded font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Ubah
            </button>
          </span>
        )}
      </div>
      {draft !== null && (
        <>
          <div className="flex gap-2">
            <Input
              id="stock-reorder"
              autoFocus
              inputMode={row.allow_decimal ? "decimal" : "numeric"}
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void save();
                }
              }}
              aria-invalid={!!error}
              className="h-9 min-w-0"
            />
            <Button type="button" size="sm" disabled={saving} onClick={() => void save()}>
              {saving ? "..." : "Simpan"}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={close}>
              Batal
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          )}
        </>
      )}
      <p className="text-xs text-muted-foreground">Stok sama atau di bawah angka ini ditandai Menipis.</p>
    </div>
  );
}

/**
 * Riwayat pergerakan baris ini. Pasang dengan key={row.id} supaya dimuat ulang.
 * `collapsible` = bisa dilipat di layar sempit (panel samping dialog).
 */
export function StockHistory({
  row,
  outletId,
  limit = 8,
  collapsible = true,
}: {
  row: InventoryRow;
  outletId: string;
  limit?: number;
  collapsible?: boolean;
}) {
  const [movements, setMovements] = useState<StockMovementRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    apiClient
      .get<StockMovementRow[]>(`/inventory/movements?outlet_id=${outletId}&item_id=${row.item_id}`)
      .then((all) => {
        if (active) setMovements(all.filter((m) => m.inventory_id === row.id).slice(0, limit));
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [row.id, row.item_id, outletId, limit]);

  return (
    <div className="flex flex-col gap-2">
      {collapsible && (
        <>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="flex h-9 items-center justify-between text-xs font-medium text-muted-foreground md:hidden"
          >
            Riwayat terakhir
            <ChevronDown aria-hidden className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
          </button>
          <p className="hidden text-xs font-medium text-muted-foreground md:block">Riwayat terakhir</p>
        </>
      )}
      <div className={cn(collapsible && !open && "hidden md:block")}>
        {failed ? (
          <p className="text-xs text-muted-foreground">Riwayat gagal dimuat.</p>
        ) : movements === null ? (
          <p className="text-xs text-muted-foreground">Memuat...</p>
        ) : movements.length === 0 ? (
          <p className="text-xs text-muted-foreground">Belum ada pergerakan stok.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {movements.map((m) => {
              const qty = Number(m.quantity);
              return (
                <li key={m.id} className="flex items-start justify-between gap-3 text-xs">
                  <span className="min-w-0 break-words">
                    <span className="font-medium">{MOVEMENT_LABELS[m.movement_type] ?? m.movement_type}</span>
                    {m.notes && <span className="text-muted-foreground"> · {m.notes}</span>}
                    <span className="block text-muted-foreground">
                      {new Date(m.created_at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}
                      {m.creator && ` · ${m.creator.name}`}
                    </span>
                  </span>
                  <span className={cn("shrink-0 font-semibold tabular-nums", qty < 0 ? "text-destructive" : "text-success")}>
                    {signed(qty)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
