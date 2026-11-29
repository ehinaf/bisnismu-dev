"use client";

import { useState } from "react";
import {
  Check,
  ChevronRight,
  CircleCheck,
  CircleDollarSign,
  MessageCircle,
  NotebookPen,
  Printer,
  Ticket,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { formatQuantity } from "@/lib/stock";
import { lineSubtotal } from "@/lib/pos-pricing";
import { MoneyInput } from "@/components/ui/money-input";
import { cn } from "@/lib/utils";
import { CHANNEL_ICONS } from "@/lib/payment-channels";
import { formatCurrency } from "@/lib/format";
import { checkPayments } from "@/lib/payment-rules";
import { suggestCashAmounts } from "@/lib/quick-cash";
import { previewRounding, previewTaxes } from "@/lib/pos-pricing";
import { useCartStore } from "@/lib/stores/cart-store";
import type {
  CheckoutQuote,
  PaymentChannel,
  RoundingMode,
  Tax,
} from "@/lib/types";
import { addMoney, subtractMoney } from "@/lib/money";
import { Tooltip } from "@/components/ui/tooltip";

export function PaymentPanel({
  subtotal,
  taxes,
  rounding,
  quote,
  quoteLoading,
  quoteError,
  channels,
  kasbonEnabled,
  onOpenVoucher,
  onSubmit,
  submitting,
  error,
  section,
}: {
  subtotal: number;
  taxes: Tax[];
  rounding: RoundingMode;
  quote: CheckoutQuote | null;
  quoteLoading: boolean;
  quoteError: string | null;
  channels: PaymentChannel[];
  kasbonEnabled: boolean;
  onOpenVoucher: () => void;
  onSubmit: (action: "save" | "print" | "wa") => void;
  submitting: boolean;
  error: string | null;
  /**
   * Alur dua langkah ala Square: "summary" = rincian & total di kolom keranjang;
   * "payment" = panel Bayar (metode, uang pas, kembalian, Simpan).
   */
  section: "summary" | "payment";
}) {
  const customer = useCartStore((s) => s.customer);
  const voucherCode = useCartStore((s) => s.voucherCode);
  const loyaltyPointsToRedeem = useCartStore((s) => s.loyaltyPointsToRedeem);
  const setLoyaltyPointsToRedeem = useCartStore(
    (s) => s.setLoyaltyPointsToRedeem,
  );
  const payments = useCartStore((s) => s.payments);
  const addPayment = useCartStore((s) => s.addPayment);
  const addKasbon = useCartStore((s) => s.addKasbon);
  const updatePaymentAmount = useCartStore((s) => s.updatePaymentAmount);
  const removePayment = useCartStore((s) => s.removePayment);
  const items = useCartStore((s) => s.items);
  const hasItems = items.length > 0;
  const itemCount = items.reduce((n, i) => n + i.quantity, 0);

  // Baris pembayaran yang baru ditambah langsung difokus (ketik nominal).
  const [focusKey, setFocusKey] = useState<string | null>(null);

  // Angka final dari quote server (diskon otomatis, voucher, pajak, pembulatan);
  // pratinjau lokal hanya pengisi sementara selama quote dimuat.
  const preview = previewTaxes(subtotal, taxes);
  const { total: previewTotal } = previewRounding(
    addMoney(subtotal, preview.taxTotal, preview.serviceChargeTotal),
    rounding,
  );
  const totalFinal = quote ? Number(quote.total) : previewTotal;
  const discountTotal = quote ? Number(quote.discount_total) : 0;
  const taxDisplay = quote
    ? addMoney(quote.tax_total, quote.service_charge_total)
    : addMoney(preview.taxTotal, preview.serviceChargeTotal);
  const discountNames = quote
    ? [
        ...quote.discounts.map((d) => d.name),
        ...(quote.voucher ? [`Voucher ${quote.voucher.code}`] : []),
      ].join(", ")
    : "";

  const check = checkPayments(totalFinal, payments);
  const totalDibayar = check.covered;
  const kembalian = check.change;
  const remaining = check.remaining;
  const blockingError =
    quoteError ?? (payments.length > 0 ? check.error : null);

  const canSubmit =
    payments.length > 0 &&
    remaining === 0 &&
    !blockingError &&
    !quoteLoading &&
    !submitting;

  const cashChannel = channels.find((c) => c.channel_type === "cash");

  // Nominal cepat mengisi baris tunai — atau membuatnya bila belum ada metode
  // apa pun: uang pas + pecahan yang lazim diberikan pembeli. Kasbon harus pas
  // sebesar sisa tagihan, jadi saat ada kasbon hanya uang pas yang ditawarkan.
  const cashPayment = payments.find(
    (p) => p.channel_type === "cash" && !p.is_receivable,
  );
  const paidByOthers = addMoney(
    ...payments.filter((p) => p !== cashPayment).map((p) => p.amount),
  );
  const cashDue = Math.max(0, subtractMoney(totalFinal, paidByOthers));
  const hasKasbon = payments.some((p) => p.is_receivable);
  const quickCash =
    cashChannel && cashDue > 0 && (payments.length === 0 || cashPayment)
      ? [cashDue, ...(hasKasbon ? [] : suggestCashAmounts(cashDue))]
      : [];

  function handleQuickCash(amount: number) {
    if (cashPayment) updatePaymentAmount(cashPayment.key, amount);
    else if (cashChannel) addPayment(cashChannel, amount);
  }

  // Kunci baris yang akan dibuat addPayment/addKasbon berikutnya — dibaca
  // sesudah set() supaya baris baru bisa langsung difokus.
  function focusNewest() {
    const latest = useCartStore.getState().payments.at(-1);
    setFocusKey(latest?.key ?? null);
  }

  // Ketuk metode: satu metode yang sudah menutup tagihan → diganti (alur umum:
  // salah pilih Tunai lalu ke QRIS). Tagihan belum tertutup → ditambah sebesar
  // sisa (bayar campuran). Metode yang sudah dipilih → fokus ke nominalnya.
  function handleSelectChannel(channel: PaymentChannel) {
    const existing = payments.find(
      (p) => p.payment_channel_id === channel.id && !p.is_receivable,
    );
    if (existing) {
      document.getElementById(`pay-${existing.key}`)?.focus();
      return;
    }
    if (payments.length === 1 && remaining === 0) {
      removePayment(payments[0].key);
      addPayment(channel, totalFinal);
    } else {
      addPayment(channel, remaining);
    }
    focusNewest();
  }

  // Kasbon menutup sisa tagihan (pas, tanpa kembalian) — memakai channel tunai.
  function handleSelectKasbon() {
    const kasbonChannel = cashChannel ?? channels[0];
    if (!kasbonChannel || !customer) return;
    const existing = payments.find((p) => p.is_receivable);
    if (existing) {
      document.getElementById(`pay-${existing.key}`)?.focus();
      return;
    }
    if (payments.length === 1 && remaining === 0) {
      removePayment(payments[0].key);
      addKasbon(kasbonChannel, totalFinal);
    } else {
      addKasbon(kasbonChannel, remaining);
    }
    focusNewest();
  }

  // Keranjang kosong: panel tenang — tidak ada deretan angka nol & tombol nonaktif.
  if (!hasItems && payments.length === 0) return null;

  if (section === "summary") {
    return (
      // Total besar ada di tombol Bayar tepat di bawahnya — di sini rincian saja.
      <div className="flex shrink-0 flex-col gap-2.5 border-t border-border px-4 py-3 text-sm">
        {/* Voucher / promo: baris tombol yang jelas (bukan chip kecil). */}
        <button
          type="button"
          onClick={onOpenVoucher}
          className={cn(
            "flex h-10 items-center gap-2.5 rounded-xl border px-3 text-left transition-colors",
            voucherCode
              ? "border-success/30 bg-success/10 text-success hover:bg-success/15"
              : "border-dashed border-border text-muted-foreground hover:border-primary/40 hover:text-primary",
          )}
        >
          <Ticket className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate font-medium">
            {voucherCode ? `Voucher ${voucherCode}` : "Punya kode voucher?"}
          </span>
          <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold">
            {voucherCode ? "Ubah" : "Pakai"}
            <ChevronRight className="h-3.5 w-3.5" />
          </span>
        </button>

        {customer && customer.loyalty_points > 0 && (
          <div className="flex flex-col gap-1.5 rounded-xl border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="loyalty-points-redeem"
                className="text-xs font-medium text-muted-foreground"
              >
                Tukar poin · saldo{" "}
                {customer.loyalty_points.toLocaleString("id-ID")}
              </label>
              <input
                id="loyalty-points-redeem"
                type="number"
                min={0}
                max={customer.loyalty_points}
                step={1}
                inputMode="numeric"
                value={loyaltyPointsToRedeem || ""}
                onChange={(event) =>
                  setLoyaltyPointsToRedeem(Number(event.target.value) || 0)
                }
                placeholder="0"
                className="h-9 w-24 rounded-lg border border-input bg-card px-2 text-right text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            {quote && quote.loyalty_points_redeemed > 0 && (
              <p className="text-right text-xs text-success">
                {quote.loyalty_points_redeemed.toLocaleString("id-ID")} poin = −{" "}
                {formatCurrency(quote.loyalty_discount)}
              </p>
            )}
          </div>
        )}

        <dl className="flex flex-col gap-1">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="tabular-nums">
              {formatCurrency(quote ? quote.subtotal : subtotal)}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="min-w-0 text-muted-foreground">
              <Tooltip content={discountNames || null} className="max-w-full">
                <span className="truncate">
                  Diskon{discountNames ? ` · ${discountNames}` : ""}
                </span>
              </Tooltip>
            </dt>
            {quote ? (
              <dd
                className={cn(
                  "shrink-0 tabular-nums",
                  discountTotal > 0 && "text-success",
                )}
              >
                {discountTotal > 0
                  ? `− ${formatCurrency(discountTotal)}`
                  : formatCurrency(0)}
              </dd>
            ) : (
              <dd className="shrink-0 text-xs text-muted-foreground">
                {quoteLoading ? "Menghitung…" : "Dihitung saat simpan"}
              </dd>
            )}
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Pajak &amp; biaya</dt>
            <dd className="tabular-nums">{formatCurrency(taxDisplay)}</dd>
          </div>
        </dl>
      </div>
    );
  }

  // ——— Panel Bayar ———
  // Desktop: dua kolom — kiri ringkasan pesanan (cek ulang sebelum terima uang),
  // kanan pembayaran. Ponsel: satu kolom, ringkasan cukup lewat total besar.

  const statusCard =
    payments.length === 0 ? (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-border px-4 py-2.5 text-sm text-muted-foreground">
        <CircleDollarSign className="h-5 w-5 shrink-0" />
        Pilih metode pembayaran untuk melanjutkan.
      </div>
    ) : remaining > 0 ? (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-warning/25 bg-warning/10 px-4 py-2.5">
        <div className="leading-tight">
          <p className="text-sm font-semibold text-warning">
            Pembayaran kurang
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Diterima {formatCurrency(totalDibayar)}
          </p>
        </div>
        <span className="text-xl font-bold tabular-nums text-warning">
          {formatCurrency(remaining)}
        </span>
      </div>
    ) : (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-success/25 bg-success/10 px-4 py-2.5">
        <div className="flex items-center gap-2.5 leading-tight">
          <CircleCheck className="h-5 w-5 shrink-0 text-success" />
          <div>
            <p className="text-sm font-semibold text-success">
              {kembalian > 0 ? "Kembalian" : "Lunas"}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Diterima {formatCurrency(totalDibayar)}
            </p>
          </div>
        </div>
        <span
          className={cn(
            "font-bold tabular-nums text-success",
            kembalian > 0 ? "text-2xl" : "text-base",
          )}
        >
          {kembalian > 0 ? formatCurrency(kembalian) : "Tanpa kembalian"}
        </span>
      </div>
    );

  return (
    // md+: tinggi modal tetap; tiap kolom menggulung sendiri, tombol Simpan selalu terlihat.
    <div className="flex min-h-0 flex-col md:h-full md:flex-row">
      {/* Kiri: ringkasan pesanan (desktop/tablet) */}
      <aside className="hidden min-h-0 flex-col border-r border-border bg-muted/40 md:flex md:w-[42%]">
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <p className="text-sm font-semibold">Ringkasan pesanan</p>
          <span className="text-xs text-muted-foreground tabular-nums">
            {itemCount} barang
          </span>
        </div>
        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-5">
          {items.map((item, index) => {
            const line = quote?.lines?.[index];
            const lineTotal = line
              ? Number(line.subtotal)
              : lineSubtotal(item.unit_price, item.quantity);
            return (
              <li
                key={item.line_key}
                className="flex items-start justify-between gap-3 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{item.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatQuantity(item.quantity)} ×{" "}
                    {formatCurrency(
                      line ? Number(line.unit_price) : item.unit_price,
                    )}
                    {item.options_label ? ` · ${item.options_label}` : ""}
                  </p>
                </div>
                <span className="shrink-0 font-medium tabular-nums">
                  {formatCurrency(lineTotal)}
                </span>
              </li>
            );
          })}
        </ul>
        <dl className="flex flex-col gap-1.5 border-t border-border px-5 py-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="tabular-nums">
              {formatCurrency(quote ? quote.subtotal : subtotal)}
            </dd>
          </div>
          {discountTotal > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="min-w-0 text-muted-foreground">
                <Tooltip content={discountNames || null} className="max-w-full">
                  <span className="truncate">
                    Diskon{discountNames ? ` · ${discountNames}` : ""}
                  </span>
                </Tooltip>
              </dt>
              <dd className="shrink-0 tabular-nums text-success">
                − {formatCurrency(discountTotal)}
              </dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Pajak &amp; biaya</dt>
            <dd className="tabular-nums">{formatCurrency(taxDisplay)}</dd>
          </div>
          {quote && Number(quote.rounding_adjustment) !== 0 && (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Pembulatan</dt>
              <dd className="tabular-nums">
                {formatCurrency(quote.rounding_adjustment)}
              </dd>
            </div>
          )}
          <div className="mt-1 flex items-baseline justify-between border-t border-border pt-2.5">
            <dt className="font-semibold">Total</dt>
            <dd className="text-lg font-bold tabular-nums">
              {formatCurrency(totalFinal)}
            </dd>
          </div>
        </dl>
      </aside>

      {/* Kanan: pembayaran */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-col gap-3.5 p-5 md:min-h-0 md:flex-1 md:overflow-y-auto md:overscroll-contain md:px-5 md:py-4">
          {/* Total tagihan */}
          {/* Satu baris: label kiri, angka kanan — hemat tinggi supaya kolom tidak menggulung. */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/15 bg-primary/5 px-5 py-3">
            <div className="leading-tight">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Total tagihan
              </p>
              {quoteLoading && (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Menghitung ulang…
                </p>
              )}
            </div>
            <p className="text-3xl font-bold tracking-tight text-primary tabular-nums">
              {formatCurrency(totalFinal)}
            </p>
          </div>

          {/* Metode */}
          <section
            aria-labelledby="pay-methods"
            className="flex flex-col gap-2"
          >
            <p id="pay-methods" className="text-sm font-semibold">
              Metode pembayaran
            </p>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(6.25rem,1fr))] gap-2">
              {channels.map((c) => {
                const Icon = CHANNEL_ICONS[c.channel_type] ?? Wallet;
                const selected = payments.some(
                  (p) => p.payment_channel_id === c.id && !p.is_receivable,
                );
                return (
                  <MethodTile
                    key={c.id}
                    icon={Icon}
                    label={c.name}
                    selected={selected}
                    onClick={() => handleSelectChannel(c)}
                  />
                );
              })}
              {kasbonEnabled && (
                <MethodTile
                  icon={NotebookPen}
                  label="Kasbon"
                  tone="warning"
                  selected={hasKasbon}
                  disabled={!customer}
                  hint={!customer ? "Perlu pelanggan" : undefined}
                  onClick={handleSelectKasbon}
                />
              )}
            </div>
          </section>

          {/* Rincian per metode (nominal bisa diubah; lebih dari satu = bayar campuran) */}
          {payments.length > 0 && (
            <section
              aria-label="Rincian pembayaran"
              className="flex flex-col gap-2"
            >
              {payments.map((p) => {
                const Icon = p.is_receivable
                  ? NotebookPen
                  : (CHANNEL_ICONS[p.channel_type] ?? Wallet);
                const isCash = p === cashPayment;
                return (
                  <div
                    key={p.key}
                    className="flex flex-col gap-2 rounded-xl border border-border p-2.5"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={cn(
                          "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                          p.is_receivable
                            ? "bg-warning/10 text-warning"
                            : "bg-primary/10 text-primary",
                        )}
                      >
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <div className="min-w-0 flex-1 leading-tight">
                        <label
                          htmlFor={`pay-${p.key}`}
                          className="block truncate text-sm font-medium"
                        >
                          {p.name}
                        </label>
                        <p className="text-xs text-muted-foreground">
                          {p.is_receivable
                            ? "Dicatat sebagai piutang"
                            : isCash
                              ? "Uang diterima"
                              : "Nominal dibayar"}
                        </p>
                      </div>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                          Rp
                        </span>
                        <MoneyInput
                          id={`pay-${p.key}`}
                          autoFocus={p.key === focusKey}
                          onFocus={(e) => e.currentTarget.select()}
                          value={p.amount}
                          onValueChange={(amount) =>
                            updatePaymentAmount(p.key, amount)
                          }
                          className="h-11 w-32 pl-9 text-right text-base font-semibold tabular-nums sm:w-40"
                          placeholder="0"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => removePayment(p.key)}
                        aria-label={`Hapus pembayaran ${p.name}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    {isCash && quickCash.length > 0 && (
                      <QuickCash
                        amounts={quickCash}
                        current={p.amount}
                        onPick={handleQuickCash}
                      />
                    )}
                  </div>
                );
              })}
              {remaining > 0 && (
                <p className="text-xs text-muted-foreground">
                  Sisa {formatCurrency(remaining)} — pilih metode lain di atas
                  untuk bayar campuran.
                </p>
              )}
            </section>
          )}

          {/* Belum ada metode: tunai cepat langsung dari sini */}
          {payments.length === 0 && quickCash.length > 0 && (
            <section aria-label="Tunai cepat" className="flex flex-col gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Tunai cepat — uang diterima
              </p>
              <QuickCash
                amounts={quickCash}
                current={null}
                onPick={handleQuickCash}
              />
            </section>
          )}

          {statusCard}
        </div>

        {/* Aksi — selalu terlihat di dasar */}
        <div className="sticky bottom-0 flex shrink-0 flex-col gap-2 border-t border-border bg-card p-5 md:static md:px-5 md:py-4">
          {blockingError && (
            <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">
              {blockingError}
            </p>
          )}
          {error && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => onSubmit("save")}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              "Memproses..."
            ) : (
              <>
                <CircleCheck className="h-5 w-5" />
                Simpan Transaksi
                <Kbd className="hidden border-primary-foreground/30 bg-primary-foreground/10 text-primary-foreground md:inline-flex">
                  F9
                </Kbd>
              </>
            )}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="h-10 rounded-xl"
              disabled={!canSubmit}
              onClick={() => onSubmit("print")}
            >
              <Printer className="mr-2 h-4 w-4" />
              Simpan &amp; Cetak
            </Button>
            <Button
              variant="outline"
              className="h-10 rounded-xl"
              disabled={!canSubmit}
              onClick={() => onSubmit("wa")}
            >
              <MessageCircle className="mr-2 h-4 w-4" />
              Simpan &amp; WA
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Kotak metode bayar (ala contoh: Tunai / QRIS / Kartu) — ikon + nama, terpilih
// = bingkai & latar biru + tanda centang.
export function MethodTile({
  icon: Icon,
  label,
  selected,
  disabled,
  hint,
  tone = "primary",
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  selected: boolean;
  disabled?: boolean;
  hint?: string;
  tone?: "primary" | "warning";
  onClick: () => void;
}) {
  return (
    <Tooltip content={disabled ? hint : null} className="flex">
      <button
        type="button"
        aria-pressed={selected}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          "relative flex h-[3.75rem] w-full flex-col items-center justify-center gap-1 rounded-xl border px-2 text-sm font-medium transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          selected
            ? tone === "warning"
              ? "border-warning bg-warning/10 text-warning ring-1 ring-warning"
              : "border-primary bg-primary/5 text-primary ring-1 ring-primary"
            : "border-border bg-card hover:border-primary/40 hover:bg-muted/60",
          disabled &&
            "cursor-not-allowed opacity-50 hover:border-border hover:bg-card",
        )}
      >
        {selected && (
          <span
            className={cn(
              "absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full",
              tone === "warning"
                ? "bg-warning text-background"
                : "bg-primary text-primary-foreground",
            )}
          >
            <Check className="h-3 w-3" strokeWidth={3} />
          </span>
        )}
        <Icon
          className={cn(
            "h-5 w-5 shrink-0",
            !selected &&
              (tone === "warning" ? "text-warning" : "text-muted-foreground"),
          )}
        />
        <span className="max-w-full truncate leading-none">{label}</span>
        {hint && (
          <span className="max-w-full truncate text-[11px] font-normal leading-none text-muted-foreground">
            {hint}
          </span>
        )}
      </button>
    </Tooltip>
  );
}

// Pecahan uang cepat: "Uang Pas" + nominal yang lazim diberikan pembeli.
export function QuickCash({
  amounts,
  current,
  onPick,
}: {
  amounts: number[];
  current: number | null;
  onPick: (amount: number) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {amounts.map((amount, i) => {
        const selected = current === amount;
        return (
          <button
            key={amount}
            type="button"
            aria-pressed={selected}
            onClick={() => onPick(amount)}
            className={cn(
              "h-10 rounded-lg border px-2 text-sm font-medium tabular-nums transition-colors",
              selected
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card hover:border-primary/40 hover:bg-muted/60",
            )}
          >
            {i === 0 ? "Uang Pas" : formatCurrency(amount)}
          </button>
        );
      })}
    </div>
  );
}
