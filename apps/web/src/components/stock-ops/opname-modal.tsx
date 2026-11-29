"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatQuantity, parseQuantity } from "@/lib/stock";
import { OPNAME_STATUS, opnameDifference, opnameDifferences, opnameLineName, shortDate } from "@/lib/stock-ops";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { StockOpname } from "@/lib/types";

// Satu jendela untuk melihat selisih sekaligus mengisi hitungan fisik.
export function OpnameModal({
  opname,
  onSaved,
  onComplete,
  onCancel,
  onClose,
}: {
  opname: StockOpname;
  onSaved: () => void;
  onComplete: () => void;
  onCancel: () => void;
  onClose: () => void;
}) {
  const draft = opname.status === "draft";
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [onlyDifferent, setOnlyDifferent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filled = Object.entries(counts).filter(([, value]) => value.trim() !== "");
  const differences = opnameDifferences(opname).length;
  const q = query.trim().toLowerCase();
  const lines = opname.items.filter(
    (l) => (!onlyDifferent || opnameDifference(l) !== 0) && (!q || opnameLineName(l).toLowerCase().includes(q)),
  );

  async function saveCounts() {
    setError(null);
    const items = filled.map(([id, value]) => ({ id, counted_qty: parseQuantity(value) }));
    const invalid = items.find((i) => Number.isNaN(i.counted_qty));
    if (invalid) {
      const line = opname.items.find((l) => l.id === invalid.id);
      return setError(`Hitungan ${line ? opnameLineName(line) : ""} harus angka, maksimal 3 angka di belakang koma.`);
    }
    setSaving(true);
    try {
      // Hanya baris yang diisi: server membandingkannya dengan stok sistem saat ini.
      await apiClient.put(`/inventory/opnames/${opname.id}/counts`, { items });
      toast.success("Hitungan fisik disimpan.");
      setCounts({});
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan hitungan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={opname.opname_number}
      description={`${opname.outlet.name} · ${shortDate(opname.created_at)}`}
      className="sm:max-w-2xl"
      bodyClassName="flex flex-col overflow-hidden p-0"
    >
      <div className="flex shrink-0 flex-col gap-3 border-b border-border p-4">
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <Badge variant={OPNAME_STATUS[opname.status].variant}>{OPNAME_STATUS[opname.status].label}</Badge>
          <span>
            {opname.items.length} item · {differences} selisih
          </span>
          <label className="ml-auto flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[hsl(var(--primary))]"
              checked={onlyDifferent}
              onChange={(e) => setOnlyDifferent(e.target.checked)}
            />
            Hanya yang selisih
          </label>
        </div>
        <Input
          type="search"
          aria-label="Cari barang"
          placeholder="Cari barang…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {draft && (
          <p className="text-xs text-muted-foreground">
            Isi hanya barang yang dihitung sekarang. Selisih dihitung terhadap stok saat disimpan, jadi penjualan
            sesudahnya tidak tertimpa.
          </p>
        )}
      </div>

      <form
        id="opname-form"
        noValidate
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        onSubmit={(e) => {
          e.preventDefault();
          if (filled.length > 0) void saveCounts();
        }}
      >
        {lines.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {onlyDifferent ? "Tidak ada selisih." : "Barang tidak ditemukan."}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {lines.map((line) => {
              const diff = opnameDifference(line);
              const unit = line.item.unit?.symbol ?? "";
              return (
                <li key={line.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <label htmlFor={`count-${line.id}`} className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{opnameLineName(line)}</span>
                    <span className="block text-xs text-muted-foreground">
                      Sistem {formatQuantity(line.system_qty)} · fisik {formatQuantity(line.counted_qty)} {unit}
                    </span>
                  </label>
                  <span
                    className={cn(
                      "w-16 shrink-0 text-right font-semibold tabular-nums",
                      diff < 0 ? "text-destructive" : diff > 0 ? "text-success" : "text-muted-foreground",
                    )}
                  >
                    {diff > 0 ? "+" : ""}
                    {formatQuantity(diff)}
                  </span>
                  {draft && (
                    <Input
                      id={`count-${line.id}`}
                      inputMode="decimal"
                      placeholder="Hitung"
                      className="w-24 shrink-0 text-right"
                      value={counts[line.id] ?? ""}
                      onChange={(e) => setCounts((c) => ({ ...c, [line.id]: e.target.value }))}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </form>

      {draft && (
        <footer className="flex shrink-0 flex-col gap-3 border-t border-border bg-muted/30 px-4 py-3">
          {error && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="outline" className="mr-auto text-destructive" onClick={onCancel}>
              Batalkan opname
            </Button>
            {filled.length > 0 ? (
              <Button type="submit" form="opname-form" disabled={saving}>
                {saving ? "Menyimpan..." : `Simpan ${filled.length} hitungan`}
              </Button>
            ) : (
              <Button type="button" onClick={onComplete}>
                Selesaikan opname
              </Button>
            )}
          </div>
        </footer>
      )}
    </Modal>
  );
}
