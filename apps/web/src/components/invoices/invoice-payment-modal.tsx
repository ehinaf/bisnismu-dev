"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { useCashdrawer } from "@/lib/hooks/use-cashdrawer";
import { subtractMoney } from "@/lib/money";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import { PAYMENT_METHODS } from "@/lib/receivables";
import type { InvoiceDetail } from "@/lib/types";

/**
 * Terima pembayaran faktur (mis. satu transfer dari instansi). Server membagi
 * uangnya ke kasbon tiap transaksi, mulai dari bagian teratas.
 */
export function InvoicePaymentModal({
  invoice,
  onSaved,
  onClose,
}: {
  invoice: InvoiceDetail;
  onSaved: (invoice: InvoiceDetail) => void;
  onClose: () => void;
}) {
  const remaining = Number(invoice.totals.amount_due);
  const [amount, setAmount] = useState(remaining);
  const [method, setMethod] = useState("transfer");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const outlet = useActiveOutlet();
  const { session: drawer, refresh: refreshDrawer } = useCashdrawer();
  // null = ikut bawaan: tercentang selama laci outlet aktif terbuka.
  const [drawerChoice, setDrawerChoice] = useState<boolean | null>(null);
  const intoDrawer = method === "cash" && !!outlet && !!drawer && (drawerChoice ?? true);

  const outletId = outlet?.id;
  useEffect(() => {
    if (outletId) void refreshDrawer(outletId);
  }, [outletId, refreshDrawer]);

  async function handleSubmit() {
    setError(null);
    if (amount <= 0) return setError("Isi jumlah yang dibayar.");
    if (amount > remaining) return setError(`Melebihi sisa tagihan ${formatCurrency(remaining)}.`);
    setSaving(true);
    try {
      const saved = await apiClient.post<InvoiceDetail>(`/invoices/${invoice.id}/payments`, {
        amount,
        payment_method: method,
        ...(intoDrawer ? { paid_to_drawer: true, outlet_id: outlet!.id } : {}),
      });
      if (intoDrawer) void refreshDrawer(outlet!.id);
      toast.success(`Pembayaran ${formatCurrency(amount)} dicatat${intoDrawer ? " dan masuk laci" : ""}.`);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal mencatat pembayaran.");
      // Shift bisa baru saja ditutup di perangkat lain.
      if (outletId) void refreshDrawer(outletId);
    } finally {
      setSaving(false);
    }
  }

  const left = subtractMoney(remaining, amount);

  return (
    <Modal open onClose={onClose} title="Terima Pembayaran Faktur" description={`${invoice.invoice_number} · ${invoice.bill_to_name}`}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <div className="flex items-end justify-between gap-3 rounded-xl bg-muted px-4 py-3">
          <span className="text-sm text-muted-foreground">Sisa tagihan</span>
          <span className="text-2xl font-semibold tabular-nums">{formatCurrency(remaining)}</span>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="invoice-payment">Jumlah dibayar (Rp)</Label>
            <button
              type="button"
              onClick={() => setAmount(remaining)}
              className="text-sm font-medium text-primary hover:underline"
            >
              Lunasi
            </button>
          </div>
          <MoneyInput
            id="invoice-payment"
            autoFocus
            placeholder="0"
            className="h-12 text-lg font-semibold"
            value={amount}
            onValueChange={setAmount}
          />
          {amount > 0 && left >= 0 && (
            <p className="text-xs text-muted-foreground">
              {left === 0 ? "Faktur ini akan lunas." : `Sisa setelah dibayar ${formatCurrency(left)} — bagian teratas dilunasi lebih dulu.`}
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
        </div>
        {method === "cash" && outlet && (
          <label
            className={cn(
              "flex items-start gap-3 rounded-xl border px-3 py-2.5",
              intoDrawer ? "border-primary bg-primary/5" : "border-border",
              drawer ? "cursor-pointer" : "cursor-not-allowed",
            )}
          >
            <input
              type="checkbox"
              checked={intoDrawer}
              disabled={!drawer}
              onChange={(e) => setDrawerChoice(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium">Masuk ke laci {outlet.name}</span>
              <span className="block text-xs text-muted-foreground">
                {drawer
                  ? "Sekaligus dicatat sebagai Kas Masuk di shift yang sedang terbuka. Hilangkan centang bila uangnya tidak masuk laci."
                  : "Laci outlet ini belum dibuka — pembayaran dicatat tanpa masuk laci."}
              </span>
            </span>
          </label>
        )}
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
            {saving ? "Menyimpan..." : "Simpan pembayaran"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
