"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { apiClient, ApiError } from "@/lib/api-client";
import { lineName, lineRemaining } from "@/lib/purchases";
import { formatQuantity, parseQuantity, quantityToInput } from "@/lib/stock";
import { toast } from "@/lib/stores/toast-store";
import type { PurchaseOrder } from "@/lib/types";

export function ReceiveModal({
  order,
  onSaved,
  onClose,
}: {
  order: PurchaseOrder;
  onSaved: () => void;
  onClose: () => void;
}) {
  const open = order.items.filter((line) => lineRemaining(line) > 0);
  // Default: seluruh sisa diterima — kasus paling umum.
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(open.map((line) => [line.id, quantityToInput(lineRemaining(line))])),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    setError(null);
    const parsed = open.map((line) => {
      const text = (quantities[line.id] ?? "").trim();
      return { line, quantity: text ? parseQuantity(text) : 0 };
    });
    const invalid = parsed.find((p) => Number.isNaN(p.quantity) || p.quantity > lineRemaining(p.line));
    if (invalid) {
      return setError(
        `Jumlah ${lineName(invalid.line)} harus angka, maksimal sisa ${formatQuantity(lineRemaining(invalid.line))}.`,
      );
    }
    const items = parsed.filter((p) => p.quantity > 0).map((p) => ({ id: p.line.id, quantity: p.quantity }));
    if (items.length === 0) return setError("Masukkan jumlah barang yang diterima.");
    setSaving(true);
    try {
      await apiClient.post(`/procurement/purchase-orders/${order.id}/receive`, { items });
      toast.success("Penerimaan barang dicatat; stok dan HPP diperbarui.");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal mencatat penerimaan barang.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Catat Penerimaan" description={order.po_number} className="sm:max-w-lg">
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <p className="text-sm text-muted-foreground">
          Isi jumlah yang benar-benar datang. Yang belum datang bisa dicatat lagi nanti.
        </p>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {open.map((line) => (
            <li key={line.id} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-3 px-3 py-2.5">
              <Label htmlFor={`receive-${line.id}`}>
                {lineName(line)}
                <span className="block text-xs font-normal text-muted-foreground">
                  Sisa {formatQuantity(lineRemaining(line))} {line.item.unit?.symbol ?? "unit"}
                </span>
              </Label>
              <Input
                id={`receive-${line.id}`}
                inputMode="decimal"
                placeholder="0"
                className="text-right"
                value={quantities[line.id] ?? ""}
                onChange={(e) => setQuantities((q) => ({ ...q, [line.id]: e.target.value }))}
              />
            </li>
          ))}
        </ul>
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Menyimpan..." : "Catat penerimaan"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
