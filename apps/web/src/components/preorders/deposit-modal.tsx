"use client";

import { useEffect, useState } from "react";
import { Wallet } from "lucide-react";
import { MethodTile } from "@/components/pos/payment-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { CHANNEL_ICONS } from "@/lib/payment-channels";
import type { PaymentChannel, PreorderDetail } from "@/lib/types";

// Terima DP / cicilan uang muka untuk pesanan aktif. DP tidak boleh melebihi sisa
// tagihan (server memeriksa ulang); DP tunai masuk ke laci shift yang buka.
export function DepositModal({
  open,
  order,
  channels,
  onClose,
  onSaved,
}: {
  open: boolean;
  order: PreorderDetail;
  channels: PaymentChannel[];
  onClose: () => void;
  onSaved: (order: PreorderDetail) => void;
}) {
  const due = Number(order.amount_due);
  const [channelId, setChannelId] = useState<string | null>(null);
  const [amount, setAmount] = useState(0);
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setChannelId(channels.find((c) => c.channel_type === "cash")?.id ?? channels[0]?.id ?? null);
    // Belum ada DP: usulkan separuh; sudah ada: usulkan pelunasan sisa.
    setAmount(Number(order.deposit_total) > 0 ? due : Math.round(due / 2 / 1000) * 1000);
    setReference("");
    setError(null);
  }, [open, channels, due, order.deposit_total]);

  const channel = channels.find((c) => c.id === channelId) ?? null;
  const tooBig = amount > due;
  const valid = !!channel && amount > 0 && !tooBig;

  async function submit() {
    if (!valid || !channel) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await apiClient.post<PreorderDetail>(`/preorders/${order.id}/deposits`, {
        payment_channel_id: channel.id,
        amount,
        ...(reference.trim() ? { reference_number: reference.trim() } : {}),
      });
      onSaved(saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal mencatat DP.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      title="Terima DP"
      description={`${order.transaction_number} · sisa tagihan ${formatCurrency(due)}`}
      className="sm:max-w-lg"
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(6.25rem,1fr))] gap-2">
          {channels.map((c) => (
            <MethodTile
              key={c.id}
              icon={CHANNEL_ICONS[c.channel_type] ?? Wallet}
              label={c.name}
              selected={c.id === channelId}
              onClick={() => setChannelId(c.id)}
            />
          ))}
        </div>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="deposit-amount">Nominal</Label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">Rp</span>
            <MoneyInput
              id="deposit-amount"
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              value={amount}
              onValueChange={setAmount}
              className="h-11 w-44 pl-9 text-right text-base font-semibold tabular-nums"
              placeholder="0"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: "50% sisa", value: Math.round(due / 2 / 1000) * 1000 },
            { label: "Lunasi sisa", value: due },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setAmount(preset.value)}
              className="h-8 rounded-full border border-border px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              {preset.label} · {formatCurrency(preset.value)}
            </button>
          ))}
        </div>
        {channel && channel.channel_type !== "cash" && (
          <Input
            aria-label="Nomor referensi"
            value={reference}
            maxLength={100}
            onChange={(e) => setReference(e.target.value)}
            placeholder="No. referensi / bukti transfer (opsional)"
          />
        )}
        <p className="text-xs text-muted-foreground">
          {channel?.channel_type === "cash"
            ? "Uang tunai masuk ke laci shift yang sedang buka."
            : "Pelunasan penuh tetap dilakukan dengan tombol Selesaikan saat pesanan diserahkan."}
        </p>
        {tooBig && <p className="text-sm text-destructive">DP melebihi sisa tagihan {formatCurrency(due)}.</p>}
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button disabled={!valid || saving} onClick={() => void submit()}>
            {saving ? "Menyimpan…" : `Terima ${formatCurrency(amount)}`}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
