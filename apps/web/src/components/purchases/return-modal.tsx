"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { addMoney, multiplyMoney, subtractMoney } from "@/lib/money";
import { lineName, lineReturnable, lineUnit } from "@/lib/purchases";
import { formatQuantity, parseQuantity } from "@/lib/stock";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { PurchaseOrder } from "@/lib/types";

const qtyOf = (text: string | undefined) => {
  const value = text?.trim() ?? "";
  return value ? parseQuantity(value) : 0;
};

/** Retur barang yang sudah diterima ke supplier: stok keluar dan tagihan PO turun. */
export function ReturnModal({
  order,
  onSaved,
  onClose,
}: {
  order: Pick<PurchaseOrder, "id" | "po_number" | "items" | "outlet" | "total_amount" | "amount_paid">;
  onSaved: () => void;
  onClose: () => void;
}) {
  const lines = order.items.filter((line) => lineReturnable(line) > 0);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const firstInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => firstInput.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  const invalid = (line: (typeof lines)[number]) => {
    const qty = qtyOf(quantities[line.id]);
    return Number.isNaN(qty) || qty > lineReturnable(line);
  };
  const picked = lines.filter((line) => qtyOf(quantities[line.id]) > 0 && !invalid(line));
  // Perkiraan: server menilai retur dengan harga rata-rata penerimaan baris itu.
  const value = addMoney(...picked.map((line) => multiplyMoney(line.unit_cost, qtyOf(quantities[line.id]))));
  const nextTotal = subtractMoney(order.total_amount, value);
  const overpaid = subtractMoney(order.amount_paid, nextTotal);

  async function submit() {
    setError(null);
    const bad = lines.find(invalid);
    if (bad) return setError(`Jumlah retur ${lineName(bad)} maksimal ${formatQuantity(lineReturnable(bad))}.`);
    if (picked.length === 0) return setError("Isi jumlah barang yang diretur.");
    if (reason.trim().length < 3) return setError("Tulis alasan retur (minimal 3 huruf).");
    setSaving(true);
    try {
      await apiClient.post(`/procurement/purchase-orders/${order.id}/returns`, {
        items: picked.map((line) => ({ id: line.id, quantity: qtyOf(quantities[line.id]) })),
        reason: reason.trim(),
      });
      toast.success("Retur dicatat; stok berkurang dan tagihan PO diperbarui.");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal mencatat retur.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => !saving && onClose()}
      title="Retur barang ke supplier"
      description={`${order.po_number} · stok keluar dari ${order.outlet.name}`}
      className="sm:max-w-xl"
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) void submit();
        }}
      >
        <p className="text-sm text-muted-foreground">
          Untuk barang rusak, salah kirim, atau tidak sesuai pesanan yang dikembalikan ke supplier.
        </p>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {lines.map((line, index) => {
            const unit = lineUnit(line);
            const bad = invalid(line);
            return (
              <li key={line.id} className="grid grid-cols-[minmax(0,1fr)_8.5rem] items-center gap-3 px-3 py-3">
                <label htmlFor={`return-${line.id}`} className="min-w-0">
                  <span className="block truncate text-sm font-medium">{lineName(line)}</span>
                  <span className="block text-xs text-muted-foreground">
                    Diterima {formatQuantity(line.quantity_received)}
                    {Number(line.quantity_returned) > 0 && ` · sudah diretur ${formatQuantity(line.quantity_returned)}`} ·
                    bisa diretur {formatQuantity(lineReturnable(line))} {unit}
                  </span>
                  {bad && <span className="block text-xs text-destructive">Maksimal {formatQuantity(lineReturnable(line))} {unit}</span>}
                </label>
                <div className="relative">
                  <Input
                    id={`return-${line.id}`}
                    ref={index === 0 ? firstInput : undefined}
                    inputMode="decimal"
                    placeholder="0"
                    aria-invalid={bad}
                    className={cn("pr-11 text-right tabular-nums", bad && "border-destructive")}
                    value={quantities[line.id] ?? ""}
                    onChange={(e) => {
                      setError(null);
                      setQuantities((q) => ({ ...q, [line.id]: e.target.value }));
                    }}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                    {unit}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="return-reason">Alasan retur</Label>
          <Input
            id="return-reason"
            maxLength={255}
            placeholder="mis. Kemasan rusak, salah ukuran"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        {picked.length > 0 && (
          <div className="rounded-xl bg-muted/50 p-3 text-sm">
            <p>
              Tagihan turun kira-kira <span className="font-semibold tabular-nums">{formatCurrency(value)}</span> menjadi{" "}
              <span className="font-semibold tabular-nums">{formatCurrency(Math.max(0, nextTotal))}</span>.
            </p>
            {overpaid > 0 && (
              <p className="mt-1 text-xs text-warning">
                PO ini sudah dibayar {formatCurrency(order.amount_paid)} — setelah retur akan lebih bayar sekitar{" "}
                {formatCurrency(overpaid)}. Catat uang kembalinya saat supplier mengembalikan.
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              Nilai pasti memakai harga rata-rata penerimaan barang itu. Retur tercatat di log audit.
            </p>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" disabled={saving || picked.length === 0}>
            {saving ? "Menyimpan..." : "Simpan retur"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
