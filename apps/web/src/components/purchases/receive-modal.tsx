"use client";

import { useRef, useState } from "react";
import { Camera, X } from "lucide-react";
import { uploadPurchaseAttachment } from "@/components/purchases/attachments-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { apiClient, ApiError } from "@/lib/api-client";
import { ACCEPTED_IMAGE_TYPES, resizeImage } from "@/lib/image-resize";
import { formatCurrency } from "@/lib/format";
import { addMoney, multiplyMoney } from "@/lib/money";
import { costDiffPercent, lineName, lineRemaining, lineUnit } from "@/lib/purchases";
import { formatQuantity, parseQuantity, quantityToInput } from "@/lib/stock";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { PurchaseOrder } from "@/lib/types";

type FullLine = PurchaseOrder["items"][number];
/** Kasir menerima PO tanpa harga beli (GET /procurement/incoming). */
type Line = Pick<FullLine, "id" | "quantity_ordered" | "quantity_received" | "item" | "variant"> & { unit_cost?: string };

interface Entry {
  quantity: string;
  /** null = harga sama dengan PO. */
  cost: number | null;
}

/** Jumlah dari isian; kosong = 0, tidak valid = NaN. */
const qtyOf = (entry: Entry | undefined) => {
  const text = entry?.quantity.trim() ?? "";
  return text ? parseQuantity(text) : 0;
};

export function ReceiveModal({
  order,
  onSaved,
  onClose,
}: {
  order: Pick<PurchaseOrder, "id" | "po_number" | "outlet"> & { items: Line[] };
  onSaved: (updated: { status: string }) => void;
  onClose: () => void;
}) {
  const open = order.items.filter((line) => lineRemaining(line) > 0);
  // Tanpa harga beli (kasir): harga nota tidak bisa diubah dan nilai tidak ditampilkan.
  const showPrices = order.items.every((line) => line.unit_cost !== undefined);
  const fullEntries = () =>
    Object.fromEntries(open.map((line) => [line.id, { quantity: quantityToInput(lineRemaining(line)), cost: null }]));
  // Default: seluruh sisa diterima — kasus paling umum.
  const [entries, setEntries] = useState<Record<string, Entry>>(fullEntries);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  const update = (id: string, patch: Partial<Entry>) => {
    setError(null);
    setEntries((all) => ({ ...all, [id]: { ...(all[id] ?? { quantity: "", cost: null }), ...patch } }));
  };

  const costOf = (line: Line) => entries[line.id]?.cost ?? Number(line.unit_cost);
  const invalid = (line: Line) => {
    const qty = qtyOf(entries[line.id]);
    return Number.isNaN(qty) || qty > lineRemaining(line);
  };
  const receiving = open.filter((line) => qtyOf(entries[line.id]) > 0 && !invalid(line));
  const value = addMoney(...receiving.map((line) => multiplyMoney(costOf(line), qtyOf(entries[line.id]))));
  const completes =
    order.items.every((line) => lineRemaining(line) === 0 || qtyOf(entries[line.id]) >= lineRemaining(line));
  const stillWaiting = open.filter((line) => !(qtyOf(entries[line.id]) >= lineRemaining(line))).length;
  const allFull = open.every((line) => qtyOf(entries[line.id]) === lineRemaining(line));
  const allEmpty = open.every((line) => qtyOf(entries[line.id]) === 0);

  async function handleSubmit() {
    setError(null);
    const bad = open.find(invalid);
    if (bad) {
      return setError(`Jumlah ${lineName(bad)} harus angka, maksimal sisa ${formatQuantity(lineRemaining(bad))}.`);
    }
    const badCost = receiving.find((line) => entries[line.id]?.cost !== null && !(costOf(line) > 0));
    if (badCost) return setError(`Isi harga di nota untuk ${lineName(badCost)}.`);
    if (receiving.length === 0) return setError("Masukkan jumlah barang yang diterima.");
    setSaving(true);
    try {
      const updated = await apiClient.post<{ status: string }>(`/procurement/purchase-orders/${order.id}/receive`, {
        items: receiving.map((line) => {
          const cost = entries[line.id]?.cost;
          return {
            id: line.id,
            quantity: qtyOf(entries[line.id]),
            ...(cost !== null && cost !== undefined && cost !== Number(line.unit_cost) ? { unit_cost: cost } : {}),
          };
        }),
      });
      if (photo) {
        // Penerimaan sudah tersimpan; foto gagal tidak membatalkannya.
        await uploadPurchaseAttachment(order.id, photo).catch((err) =>
          toast.error(
            `Penerimaan tersimpan, tapi foto nota gagal diunggah.${err instanceof ApiError ? ` ${err.message}` : ""} Tambahkan dari halaman detail PO.`,
          ),
        );
      }
      toast.success(
        updated.status === "received"
          ? `${order.po_number} selesai diterima; stok dan HPP diperbarui.`
          : "Penerimaan dicatat; stok dan HPP diperbarui. Sisanya masih ditunggu.",
      );
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal mencatat penerimaan barang.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => !saving && onClose()}
      title="Catat penerimaan barang"
      description={`${order.po_number} · masuk ke stok ${order.outlet.name}`}
      className="sm:max-w-2xl"
      bodyClassName="flex flex-col overflow-hidden p-0"
    >
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Isi jumlah yang benar-benar datang. Yang belum datang bisa dicatat lagi nanti.
            </p>
            <div className="flex gap-1.5">
              <Button type="button" size="sm" variant="outline" disabled={allFull} onClick={() => setEntries(fullEntries())}>
                Terima semua sisa
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={allEmpty}
                onClick={() =>
                  setEntries((all) =>
                    Object.fromEntries(open.map((l) => [l.id, { quantity: "", cost: all[l.id]?.cost ?? null }])),
                  )
                }
              >
                Kosongkan
              </Button>
            </div>
          </div>

          <ul className="divide-y divide-border rounded-xl border border-border">
            {open.map((line) => {
              const entry = entries[line.id];
              const unit = lineUnit(line);
              const bad = invalid(line);
              const remaining = lineRemaining(line);
              const qty = qtyOf(entry);
              const diff = entry?.cost !== null && entry?.cost !== undefined ? costDiffPercent(entry.cost, Number(line.unit_cost)) : null;
              return (
                <li key={line.id} className="flex flex-col gap-2 px-3 py-3">
                  <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] items-center gap-3">
                    <label htmlFor={`receive-${line.id}`} className="min-w-0">
                      <span className="block truncate text-sm font-medium">{lineName(line)}</span>
                      <span className="block text-xs text-muted-foreground">
                        Dipesan {formatQuantity(line.quantity_ordered)}
                        {Number(line.quantity_received) > 0 && ` · sudah ${formatQuantity(line.quantity_received)}`} ·{" "}
                        <span className="font-medium text-foreground">
                          sisa {formatQuantity(remaining)} {unit}
                        </span>
                      </span>
                    </label>
                    <div className="relative">
                      <Input
                        id={`receive-${line.id}`}
                        inputMode="decimal"
                        placeholder="0"
                        aria-invalid={bad}
                        className={cn("pr-11 text-right tabular-nums", bad && "border-destructive")}
                        value={entry?.quantity ?? ""}
                        onChange={(e) => update(line.id, { quantity: e.target.value })}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                        {unit}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
                    {qty > 0 && qty < remaining && !bad && (
                      <span className="text-info">
                        Kurang {formatQuantity(remaining - qty)} {unit} — tetap ditunggu
                      </span>
                    )}
                    {bad && <span className="text-destructive">Maksimal {formatQuantity(remaining)} {unit}</span>}
                    {!showPrices ? null : entry?.cost === null || entry?.cost === undefined ? (
                      <button
                        type="button"
                        onClick={() => update(line.id, { cost: Number(line.unit_cost) })}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        Harga {formatCurrency(line.unit_cost ?? 0)} ·{" "}
                        <span className="font-medium text-primary">Harga di nota berbeda?</span>
                      </button>
                    ) : (
                      <span className="flex flex-wrap items-center gap-2">
                        <label htmlFor={`receive-cost-${line.id}`} className="text-muted-foreground">
                          Harga di nota / {unit}
                        </label>
                        <MoneyInput
                          id={`receive-cost-${line.id}`}
                          autoFocus
                          className="h-8 w-32 text-right tabular-nums"
                          value={entry.cost}
                          onValueChange={(cost) => update(line.id, { cost })}
                        />
                        <span className={cn(diff ? "text-warning" : "text-muted-foreground")}>
                          {diff ? `${diff > 0 ? "+" : ""}${diff}% dari PO (${formatCurrency(line.unit_cost ?? 0)})` : `PO ${formatCurrency(line.unit_cost ?? 0)}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => update(line.id, { cost: null })}
                          className="font-medium text-muted-foreground hover:text-foreground"
                        >
                          Pakai harga PO
                        </button>
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {open.some((line) => entries[line.id]?.cost !== null && entries[line.id]?.cost !== undefined) && (
            <p className="text-xs text-muted-foreground">
              Harga nota dipakai untuk HPP rata-rata dan tagihan PO, juga untuk sisa barang yang masih ditunggu. Perubahan
              harga tercatat di log audit.
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border px-5 py-3 text-sm">
          <input
            ref={photoInput}
            type="file"
            accept={ACCEPTED_IMAGE_TYPES}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                try {
                  setPhoto(await resizeImage(file, 1600));
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Gagal memproses foto.");
                }
              }
              e.target.value = "";
            }}
          />
          {photo ? (
            <span className="flex items-center gap-2 text-muted-foreground">
              <Camera aria-hidden className="h-4 w-4" /> Foto nota siap diunggah
              <button
                type="button"
                aria-label="Batal lampirkan foto"
                onClick={() => setPhoto(null)}
                className="rounded p-1 hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ) : (
            <Button type="button" size="sm" variant="ghost" onClick={() => photoInput.current?.click()}>
              <Camera className="h-4 w-4" /> Lampirkan foto nota (opsional)
            </Button>
          )}
        </div>
        <footer className="flex shrink-0 flex-col gap-3 border-t border-border bg-muted/30 px-5 py-3">
          {error && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              {showPrices && <span className="font-semibold tabular-nums">{formatCurrency(value)} · </span>}
              <span className="text-muted-foreground">
                {receiving.length} barang masuk stok ·{" "}
                {receiving.length === 0
                  ? "belum ada yang diisi"
                  : completes
                    ? "PO selesai"
                    : `${stillWaiting} barang masih ditunggu`}
              </span>
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
                Batal
              </Button>
              <Button type="submit" disabled={saving || receiving.length === 0}>
                {saving ? "Menyimpan..." : "Simpan penerimaan"}
              </Button>
            </div>
          </div>
        </footer>
      </form>
    </Modal>
  );
}
