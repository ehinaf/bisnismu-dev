"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { NumberStepper } from "@/components/ui/number-stepper";
import { apiClient, ApiError } from "@/lib/api-client";
import { compareTables } from "@/lib/tables";
import { cn } from "@/lib/utils";
import type { DiningTable } from "@/lib/types";

/** Nama meja berikutnya: angka terakhir +1 dengan awalan yang sama ("Meja 6" → "Meja 7"). */
function suggestName(tables: DiningTable[], area: string): string {
  const pool = tables.filter((t) => (t.area ?? "") === area);
  const last = [...(pool.length ? pool : tables)].sort(compareTables).at(-1)?.name;
  const match = last?.match(/^(.*?)(\d+)$/);
  if (match) return `${match[1]}${Number(match[2]) + 1}`;
  return `Meja ${tables.length + 1}`;
}

/**
 * Tambah / ubah meja: nama, area (pilih dari area yang sudah ada atau ketik
 * baru), kapasitas. "Simpan & tambah lagi" untuk mengisi banyak meja sekaligus.
 */
export function TableFormModal({
  open,
  onClose,
  outletId,
  table,
  tables,
  areas,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  outletId: string;
  /** null = meja baru. */
  table: DiningTable | null;
  tables: DiningTable[];
  areas: string[];
  onSaved: (table: DiningTable, again: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [capacity, setCapacity] = useState(4);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  function reset(nextArea: string) {
    setName(table ? table.name : suggestName(tables, nextArea));
    setArea(nextArea);
    setCapacity(table?.capacity ?? 4);
    setError(null);
    requestAnimationFrame(() => nameRef.current?.select());
  }

  useEffect(() => {
    if (open) reset(table?.area ?? areas[0] ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, table?.id]);

  const duplicate = tables.some(
    (t) => t.id !== table?.id && t.name.trim().toLowerCase() === name.trim().toLowerCase(),
  );

  async function save(again: boolean) {
    if (!name.trim() || duplicate) return;
    setSaving(true);
    setError(null);
    const body = { name: name.trim(), area: area.trim() || undefined, capacity };
    try {
      const saved = table
        ? await apiClient.patch<DiningTable>(`/tenant/outlets/${outletId}/tables/${table.id}`, body)
        : await apiClient.post<DiningTable>(`/tenant/outlets/${outletId}/tables`, body);
      onSaved(saved, again);
      if (again) {
        // Meja berikutnya di area yang sama, nama otomatis dinaikkan.
        setName(suggestName([...tables, saved], area.trim()));
        requestAnimationFrame(() => nameRef.current?.select());
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan meja.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      title={table ? `Ubah ${table.name}` : "Meja baru"}
      description={table ? "Nama, area, dan jumlah kursi." : "Meja langsung muncul di denah dan bisa dipilih kasir."}
      className="sm:max-w-md"
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="table-name">Nama meja</Label>
          <Input
            id="table-name"
            ref={nameRef}
            value={name}
            maxLength={50}
            onChange={(e) => setName(e.target.value)}
            placeholder="Meja 5"
            aria-invalid={duplicate || undefined}
          />
          {duplicate && <p className="text-xs text-destructive">Nama ini sudah dipakai meja lain di outlet ini.</p>}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="table-area">Area</Label>
          {areas.length > 0 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pilih area">
              {areas.map((a) => (
                <button
                  key={a}
                  type="button"
                  aria-pressed={area === a}
                  onClick={() => {
                    setArea(a);
                    if (!table) setName(suggestName(tables, a));
                  }}
                  className={cn(
                    "h-8 rounded-full border px-3 text-sm transition-colors",
                    area === a
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card hover:border-primary/40",
                  )}
                >
                  {a}
                </button>
              ))}
            </div>
          )}
          <Input
            id="table-area"
            value={area}
            maxLength={50}
            onChange={(e) => setArea(e.target.value)}
            placeholder={areas.length ? "Atau ketik area baru, mis. Rooftop" : "Mis. Indoor, Teras, Lantai 2"}
          />
          <p className="text-xs text-muted-foreground">Meja dikelompokkan per area di denah.</p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <Label htmlFor="table-capacity">Jumlah kursi</Label>
            <p className="text-xs text-muted-foreground">Untuk melihat meja yang cukup bagi rombongan.</p>
          </div>
          <NumberStepper id="table-capacity" value={capacity} min={1} max={50} onChange={setCapacity} label="jumlah kursi" />
        </div>

        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          {!table && (
            <Button type="button" variant="outline" disabled={saving || !name.trim() || duplicate} onClick={() => void save(true)}>
              Simpan &amp; tambah lagi
            </Button>
          )}
          <Button type="submit" disabled={saving || !name.trim() || duplicate}>
            {saving ? "Menyimpan..." : table ? "Simpan" : "Tambah meja"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
