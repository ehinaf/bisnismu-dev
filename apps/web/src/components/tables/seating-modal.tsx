"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { NumberStepper } from "@/components/ui/number-stepper";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { groupTablesByArea, TABLE_STATUS_LABEL } from "@/lib/tables";
import { cn } from "@/lib/utils";
import type { DiningTable, OpenBillTransaction } from "@/lib/types";

/**
 * Pindah meja & ubah jumlah tamu sebuah open bill — juga untuk mendudukkan
 * order yang ditahan tanpa meja. Meja terisi/nonaktif tidak bisa dipilih.
 */
export function SeatingModal({
  open,
  onClose,
  outletId,
  bill,
  currentTable,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  outletId: string;
  bill: OpenBillTransaction;
  /** null = order ditahan tanpa meja. */
  currentTable: DiningTable | null;
  onSaved: (table: DiningTable | null, message: string) => void;
}) {
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [guests, setGuests] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelected(currentTable?.id ?? null);
    setGuests(bill.guest_count ?? 1);
    setError(null);
    setLoading(true);
    apiClient
      .get<DiningTable[]>(`/tenant/outlets/${outletId}/tables`)
      .then(setTables)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat meja."))
      .finally(() => setLoading(false));
  }, [open, outletId, currentTable?.id, bill.guest_count]);

  const target = tables.find((t) => t.id === selected) ?? null;
  const tableChanged = !!selected && selected !== (currentTable?.id ?? null);
  const guestsChanged = guests !== (bill.guest_count ?? 1);
  const overCapacity = !!target?.capacity && guests > target.capacity;
  const canSave = (tableChanged || guestsChanged) && (!!currentTable || !!selected);

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await apiClient.patch(`/transactions/${bill.id}/seating`, {
        ...(tableChanged ? { dining_table_id: selected } : {}),
        ...(guestsChanged ? { guest_count: guests } : {}),
      });
      const message = tableChanged
        ? currentTable
          ? `Dipindah dari ${currentTable.name} ke ${target?.name}.`
          : `Order didudukkan di ${target?.name}.`
        : `Jumlah tamu jadi ${guests} orang.`;
      onSaved(tableChanged ? target : currentTable, message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan perubahan.");
      // Meja tujuan bisa saja baru diisi kasir lain — segarkan statusnya.
      apiClient.get<DiningTable[]>(`/tenant/outlets/${outletId}/tables`).then(setTables).catch(() => {});
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      title={currentTable ? "Pindah meja & jumlah tamu" : "Dudukkan ke meja"}
      description={
        currentTable
          ? `Sekarang di ${currentTable.name}. Pesanan & tagihan ikut pindah.`
          : "Order ini jadi open bill makan di tempat di meja yang dipilih."
      }
      className="sm:max-w-2xl"
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
          <div>
            <Label htmlFor="seating-guests">Jumlah tamu</Label>
            <p className="text-xs text-muted-foreground">
              {target?.capacity ? `${target.name} punya ${target.capacity} kursi` : "Untuk laporan & kapasitas meja"}
            </p>
          </div>
          <NumberStepper id="seating-guests" value={guests} min={1} max={100} onChange={setGuests} label="jumlah tamu" />
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-sm font-semibold">{currentTable ? "Pilih meja tujuan" : "Pilih meja"}</p>
          {loading ? (
            <SkeletonRegion label="Memuat meja" className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-[4.25rem] rounded-xl" />
              ))}
            </SkeletonRegion>
          ) : tables.length === 0 ? (
            <p className="rounded-xl bg-muted/50 px-4 py-6 text-center text-sm text-muted-foreground">
              Belum ada meja di outlet ini.
            </p>
          ) : (
            <div className="flex max-h-[45dvh] flex-col gap-4 overflow-y-auto overscroll-contain pr-1">
              {groupTablesByArea(tables).map((group) => (
                <fieldset key={group.area} className="flex flex-col gap-2">
                  <legend className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {group.area}
                  </legend>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
                    {group.tables.map((t) => {
                      const isCurrent = t.id === currentTable?.id;
                      const blocked = !isCurrent && (t.status === "occupied" || t.status === "inactive");
                      const active = selected === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={blocked}
                          aria-pressed={active}
                          onClick={() => setSelected(t.id)}
                          className={cn(
                            "relative flex h-[4.25rem] flex-col justify-center rounded-xl border px-3 text-left transition-colors",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            active
                              ? "border-primary bg-primary/5 ring-1 ring-primary"
                              : blocked
                                ? "cursor-not-allowed border-dashed border-border bg-muted/40 text-muted-foreground"
                                : "border-border bg-card hover:border-primary/40",
                          )}
                        >
                          <span className="truncate pr-5 text-sm font-semibold">{t.name}</span>
                          <span className="truncate text-xs text-muted-foreground">
                            {isCurrent
                              ? "Meja sekarang"
                              : blocked
                                ? TABLE_STATUS_LABEL[t.status]
                                : [t.status === "reserved" ? "Dipesan" : null, t.capacity ? `${t.capacity} kursi` : null]
                                    .filter(Boolean)
                                    .join(" · ") || "Tersedia"}
                          </span>
                          {active && (
                            <Check aria-hidden className="absolute right-2.5 top-2.5 h-4 w-4 text-primary" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          )}
        </div>

        {overCapacity && (
          <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm">
            <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            {guests} tamu melebihi {target!.capacity} kursi di {target!.name}. Tetap bisa disimpan bila kursi ditambah.
          </p>
        )}
        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button onClick={() => void save()} disabled={!canSave || saving}>
            {saving
              ? "Menyimpan..."
              : tableChanged
                ? currentTable
                  ? `Pindah ke ${target?.name}`
                  : `Dudukkan di ${target?.name}`
                : "Simpan"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
