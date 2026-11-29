"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { subtractMoney } from "@/lib/money";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import { PAYMENT_METHODS, remainingOf } from "@/lib/receivables";
import type { CustomerReceivable } from "@/lib/types";

export function InstallmentModal({
  customerId,
  customerName,
  receivable,
  onSaved,
  onClose,
}: {
  customerId: string;
  customerName: string;
  receivable: CustomerReceivable;
  onSaved: () => void;
  onClose: () => void;
}) {
  const remaining = remainingOf(receivable);
  const [amount, setAmount] = useState(remaining);
  const [method, setMethod] = useState("cash");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    setError(null);
    if (amount <= 0) return setError("Isi jumlah cicilan.");
    if (amount > remaining) return setError(`Melebihi sisa piutang ${formatCurrency(remaining)}.`);
    setSaving(true);
    try {
      await apiClient.post(`/customers/${customerId}/receivables/${receivable.id}/payments`, {
        amount,
        payment_method: method,
      });
      toast.success(`Cicilan ${formatCurrency(amount)} dicatat.`);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal mencatat cicilan.");
    } finally {
      setSaving(false);
    }
  }

  const left = subtractMoney(remaining, amount);

  return (
    <Modal open onClose={onClose} title="Terima Cicilan Kasbon" description={customerName}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <div className="flex items-end justify-between gap-3 rounded-xl bg-muted px-4 py-3">
          <span className="text-sm text-muted-foreground">Sisa piutang</span>
          <span className="text-2xl font-semibold tabular-nums">{formatCurrency(remaining)}</span>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="installment">Jumlah dibayar (Rp)</Label>
            <button
              type="button"
              onClick={() => setAmount(remaining)}
              className="text-sm font-medium text-primary hover:underline"
            >
              Lunasi
            </button>
          </div>
          <MoneyInput
            id="installment"
            autoFocus
            placeholder="0"
            className="h-12 text-lg font-semibold"
            value={amount}
            onValueChange={setAmount}
          />
          {amount > 0 && left >= 0 && (
            <p className="text-xs text-muted-foreground">
              {left === 0 ? "Piutang ini akan lunas." : `Sisa setelah dibayar ${formatCurrency(left)}`}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Dibayar lewat</span>
          <div role="group" aria-label="Metode pembayaran" className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
            {PAYMENT_METHODS.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-pressed={method === m.value}
                onClick={() => setMethod(m.value)}
                className={cn(
                  "h-9 rounded-lg text-sm font-medium transition-colors",
                  method === m.value
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
          {method === "cash" && (
            <p className="text-xs text-muted-foreground">
              Uangnya masuk laci? Catat juga sebagai Kas Masuk di Kas & Laci supaya saldo laci cocok.
            </p>
          )}
        </div>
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
            {saving ? "Menyimpan..." : "Simpan cicilan"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
