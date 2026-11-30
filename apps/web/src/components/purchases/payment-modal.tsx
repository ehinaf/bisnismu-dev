"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { outstanding } from "@/lib/purchases";
import { toast } from "@/lib/stores/toast-store";
import type { CashDrawerSession, PurchaseOrder } from "@/lib/types";

type Method = "drawer" | "cash" | "transfer" | "other";

const METHOD_OPTIONS: Array<{ value: Method; label: string; hint: string }> = [
  { value: "drawer", label: "Tunai dari laci", hint: "Tercatat sebagai Kas Keluar di shift yang buka" },
  { value: "cash", label: "Tunai lain", hint: "Uang pribadi/kas di luar laci kasir" },
  { value: "transfer", label: "Transfer", hint: "Bank atau e-wallet" },
  { value: "other", label: "Lainnya", hint: "mis. potong retur, giro" },
];

/** Catat pembayaran ke supplier untuk satu PO (penuh atau cicil). */
export function PaymentModal({
  order,
  onSaved,
  onClose,
}: {
  order: Pick<PurchaseOrder, "id" | "po_number" | "total_amount" | "amount_paid" | "outlet" | "supplier">;
  onSaved: () => void;
  onClose: () => void;
}) {
  const left = outstanding(order);
  const [amount, setAmount] = useState(left);
  const [method, setMethod] = useState<Method>("transfer");
  const [notes, setNotes] = useState("");
  const [drawer, setDrawer] = useState<CashDrawerSession | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Fokus setelah modal terpasang (aman di StrictMode).
    const frame = requestAnimationFrame(() => amountRef.current?.select());
    apiClient
      .get<CashDrawerSession | null>(`/cashdrawer/current?outlet_id=${order.outlet.id}`)
      .then((session) => setDrawer(session ?? null))
      .catch(() => setDrawer(null));
    return () => cancelAnimationFrame(frame);
  }, [order.outlet.id]);

  const drawerBalance = drawer?.summary ? Number(drawer.summary.expected_balance) : null;
  const options = METHOD_OPTIONS.map((o) =>
    o.value === "drawer"
      ? {
          ...o,
          hint:
            drawer === undefined
              ? "Memeriksa laci…"
              : drawer
                ? `Laci ${order.outlet.name} buka · seharusnya ${formatCurrency(drawerBalance ?? 0)}`
                : `Tidak ada shift buka di ${order.outlet.name}`,
        }
      : o,
  );

  async function submit() {
    setError(null);
    if (!(amount > 0)) return setError("Isi nominal pembayaran.");
    if (amount > left) return setError(`Melebihi sisa tagihan ${formatCurrency(left)}.`);
    if (method === "drawer" && !drawer) {
      return setError(`Tidak ada shift laci yang buka di ${order.outlet.name}. Buka shift dulu, atau pilih metode lain.`);
    }
    setSaving(true);
    try {
      await apiClient.post(`/procurement/purchase-orders/${order.id}/payments`, {
        amount,
        method: method === "drawer" ? "cash" : method,
        paid_from_drawer: method === "drawer",
        notes: notes.trim() || undefined,
      });
      toast.success(
        amount === left
          ? `${order.po_number} lunas.`
          : `Pembayaran ${formatCurrency(amount)} dicatat; sisa ${formatCurrency(left - amount)}.`,
      );
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal mencatat pembayaran.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => !saving && onClose()}
      title="Catat pembayaran ke supplier"
      description={`${order.po_number}${order.supplier ? ` · ${order.supplier.name}` : ""}`}
      className="sm:max-w-lg"
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) void submit();
        }}
      >
        <dl className="grid grid-cols-3 gap-2 rounded-xl bg-muted/50 p-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Tagihan</dt>
            <dd className="font-medium tabular-nums">{formatCurrency(order.total_amount)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Sudah dibayar</dt>
            <dd className="font-medium tabular-nums">{formatCurrency(order.amount_paid)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Sisa</dt>
            <dd className="font-semibold tabular-nums">{formatCurrency(left)}</dd>
          </div>
        </dl>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="po-pay-amount">Nominal dibayar</Label>
          <MoneyInput id="po-pay-amount" ref={amountRef} value={amount} onValueChange={setAmount} />
          <div className="flex flex-wrap gap-1.5">
            {[left, Math.round(left / 2)]
              .filter((v, i, all) => v > 0 && all.indexOf(v) === i)
              .map((v, i) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAmount(v)}
                  className="rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  {i === 0 ? `Lunasi ${formatCurrency(v)}` : `Setengah ${formatCurrency(v)}`}
                </button>
              ))}
          </div>
        </div>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Dibayar dengan</legend>
          <ChoiceCards name="po-pay-method" label="Metode pembayaran" value={method} options={options} onChange={setMethod} />
          {method === "drawer" && drawerBalance !== null && amount > drawerBalance && (
            <p className="text-xs text-warning">
              Nominal lebih besar dari uang yang seharusnya ada di laci ({formatCurrency(drawerBalance)}).
            </p>
          )}
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="po-pay-notes">Catatan (opsional)</Label>
          <Input
            id="po-pay-notes"
            maxLength={255}
            placeholder="mis. Transfer BCA, no. nota supplier"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <p className="text-xs text-muted-foreground">
          Pembayaran ke supplier tidak dicatat sebagai pengeluaran — nilai barang sudah masuk HPP dan mengurangi laba saat
          terjual.
        </p>

        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Menyimpan..." : "Simpan pembayaran"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Dialog berisi alasan wajib (3–255 huruf) untuk aksi yang tercatat di audit. */
export function ReasonDialog({
  title,
  description,
  label,
  placeholder,
  confirmLabel,
  destructive,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  label: string;
  placeholder: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => ref.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <Modal open onClose={() => !busy && onClose()} title={title} className="sm:max-w-md">
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (reason.trim().length < 3) return setError("Tulis alasannya (minimal 3 huruf).");
          setBusy(true);
          setError(null);
          try {
            await onConfirm(reason.trim());
            onClose();
          } catch (err) {
            setError(err instanceof ApiError ? err.message : "Gagal menyimpan.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-muted-foreground">{description}</p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reason-input">{label}</Label>
          <Input
            id="reason-input"
            ref={ref}
            maxLength={255}
            placeholder={placeholder}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={busy}>
            {busy ? "Menyimpan..." : confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
