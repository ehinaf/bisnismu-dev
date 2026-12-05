"use client";

import { useEffect, useState } from "react";
import { CircleCheck, CircleDollarSign, MessageCircle, NotebookPen, Printer, UserPlus, UserRound, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { CheckoutProgress, type CheckoutState } from "@/components/pos/checkout-progress";
import { CustomerPickerModal } from "@/components/pos/customer-picker-modal";
import { DiscountLines } from "@/components/pos/discount-lines";
import { MethodTile, QuickCash } from "@/components/pos/payment-panel";
import { StaffAssignmentNotice } from "@/components/pos/unassigned-staff-notice";
import { VoucherModal } from "@/components/pos/voucher-modal";
import { VoucherRow } from "@/components/pos/voucher-row";
import { apiClient, ApiError } from "@/lib/api-client";
import { CHANNEL_ICONS } from "@/lib/payment-channels";
import { checkPayments } from "@/lib/payment-rules";
import { suggestCashAmounts } from "@/lib/quick-cash";
import { formatCurrency } from "@/lib/format";
import { formatQuantity } from "@/lib/stock";
import { addMoney, subtractMoney } from "@/lib/money";
import { billItemCount, itemOptionsLabel } from "@/lib/held-orders";
import { useCheckoutQuote } from "@/lib/hooks/use-checkout-quote";
import { voucherState } from "@/lib/promotions";
import { cn } from "@/lib/utils";
import type { Customer, OpenBillTransaction, PaymentChannel } from "@/lib/types";

interface BillPayment {
  key: string;
  payment_channel_id: string;
  name: string;
  channel_type: string;
  amount: number;
  is_receivable?: boolean;
}

export type BillPayAction = "save" | "print" | "wa";

let paymentSeq = 0;
const nextKey = () => `bp-${++paymentSeq}`;

// Pembayaran open bill / order ditahan — tampilan & aturan sama dengan panel
// Bayar di kasir (metode, bayar campuran, uang pas, kasbon, kembalian), plus
// voucher & tukar poin karena keduanya baru dihitung saat bill ditutup.
export function BillPaymentModal({
  open,
  onClose,
  bill,
  title,
  channels,
  kasbonEnabled,
  commissionableItemIds,
  onPaid,
}: {
  open: boolean;
  onClose: () => void;
  bill: OpenBillTransaction;
  /** Nama meja / "Order T-xxx" untuk keterangan modal. */
  title: string;
  channels: PaymentChannel[];
  kasbonEnabled: boolean;
  /** Item katalog berkomisi — barisnya perlu pengerja. */
  commissionableItemIds: ReadonlySet<string>;
  onPaid: (transactionId: string, action: BillPayAction) => void;
}) {
  // Order tanpa pelanggan boleh memilihnya sekarang (voucher berbatas, poin, kasbon).
  const [picked, setPicked] = useState<Customer | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const customer = bill.customer ?? picked;
  const pickedId = bill.customer ? undefined : picked?.id;
  const [payments, setPayments] = useState<BillPayment[]>([]);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [voucherCode, setVoucherCode] = useState<string | null>(null);
  const [voucherOpen, setVoucherOpen] = useState(false);
  const [points, setPoints] = useState(0);
  // Terisi sejak "Bayar" ditekan sampai halaman struk terbuka.
  const [checkout, setCheckout] = useState<CheckoutState | null>(null);
  const submitting = checkout !== null;
  const [error, setError] = useState<string | null>(null);
  // Pengerja yang dipilih sekarang untuk baris yang ditahan tanpa pengerja.
  const [staff, setStaff] = useState<Record<string, string | null>>({});

  // Modal dibuka ulang = mulai bersih (nominal lama bisa salah bila bill berubah).
  useEffect(() => {
    if (!open) return;
    setPayments([]);
    setStaff({});
    setError(null);
    setVoucherOpen(false);
    setPickerOpen(false);
    setPicked(null);
  }, [open]);

  const quoteBody = {
    customer_id: pickedId,
    voucher_code: voucherCode ?? undefined,
    loyalty_points_to_redeem: points > 0 ? points : undefined,
  };
  const { quote, loading: quoteLoading, error: quoteError } = useCheckoutQuote(
    open ? `/transactions/${bill.id}/quote` : null,
    quoteBody,
  );

  const total = quote ? Number(quote.total) : Number(bill.total);
  // Pesanan: DP yang sudah diterima mengurangi yang harus dibayar sekarang.
  const deposit = quote?.deposit_total ? Number(quote.deposit_total) : 0;
  const due = quote?.amount_due !== undefined ? Number(quote.amount_due) : total;
  const discountTotal = quote ? Number(quote.discount_total) : 0;
  const taxDisplay = quote ? addMoney(quote.tax_total, quote.service_charge_total) : 0;
  const check = checkPayments(due, payments);
  const { remaining, change, covered } = check;
  const blockingError = quoteError ?? (payments.length > 0 ? check.error : null);
  // DP yang sudah menutup seluruh tagihan = cukup diselesaikan tanpa pembayaran baru.
  const settledByDeposit = !!quote && deposit > 0 && due === 0;
  const canSubmit =
    (payments.length > 0 || settledByDeposit) && remaining === 0 && !blockingError && !quoteLoading && !submitting;

  const voucher = voucherState({
    code: voucherCode,
    hasItems: true,
    quote,
    loading: quoteLoading,
    error: quoteError,
  });

  const cashChannel = channels.find((c) => c.channel_type === "cash");
  const cashPayment = payments.find((p) => p.channel_type === "cash" && !p.is_receivable);
  const paidByOthers = addMoney(...payments.filter((p) => p !== cashPayment).map((p) => p.amount));
  const cashDue = Math.max(0, subtractMoney(due, paidByOthers));
  const hasKasbon = payments.some((p) => p.is_receivable);
  const quickCash =
    cashChannel && cashDue > 0 && (payments.length === 0 || cashPayment)
      ? [cashDue, ...(hasKasbon ? [] : suggestCashAmounts(cashDue))]
      : [];

  function add(channel: PaymentChannel, amount: number, receivable = false) {
    const key = nextKey();
    setPayments((list) => [
      ...list,
      {
        key,
        payment_channel_id: channel.id,
        name: receivable ? "Kasbon / Piutang" : channel.name,
        channel_type: channel.channel_type,
        amount,
        is_receivable: receivable || undefined,
      },
    ]);
    setFocusKey(key);
  }
  const update = (key: string, amount: number) =>
    setPayments((list) => list.map((p) => (p.key === key ? { ...p, amount } : p)));
  const remove = (key: string) => setPayments((list) => list.filter((p) => p.key !== key));

  // Sama dengan kasir: satu metode yang sudah menutup tagihan → diganti;
  // belum tertutup → ditambah sebesar sisa (bayar campuran).
  function handleSelectChannel(channel: PaymentChannel) {
    const existing = payments.find((p) => p.payment_channel_id === channel.id && !p.is_receivable);
    if (existing) {
      document.getElementById(`bill-pay-${existing.key}`)?.focus();
      return;
    }
    if (payments.length === 1 && remaining === 0) {
      setPayments([]);
      add(channel, due);
    } else add(channel, remaining);
  }

  function handleSelectKasbon() {
    const kasbonChannel = cashChannel ?? channels[0];
    if (!kasbonChannel || !customer) return;
    const existing = payments.find((p) => p.is_receivable);
    if (existing) {
      document.getElementById(`bill-pay-${existing.key}`)?.focus();
      return;
    }
    if (payments.length === 1 && remaining === 0) {
      setPayments([]);
      add(kasbonChannel, due, true);
    } else add(kasbonChannel, remaining, true);
  }

  // Pelanggan diganti: poin & porsi kasbon milik pelanggan lama tidak berlaku lagi.
  function pickCustomer(next: Customer | null) {
    setPicked(next);
    setPoints(0);
    setPayments((list) => list.filter((p) => !p.is_receivable));
  }

  const staffLines = bill.items
    .filter((item) => !item.served_by && !!item.item_id && commissionableItemIds.has(item.item_id))
    .map((item) => ({
      key: item.id,
      name: item.item_name_snapshot,
      detail: itemOptionsLabel(item),
      served_by: staff[item.id] ?? null,
    }));

  function handleQuickCash(amount: number) {
    if (cashPayment) update(cashPayment.key, amount);
    else if (cashChannel) add(cashChannel, amount);
  }

  async function submit(action: BillPayAction) {
    if (!canSubmit) return;
    setCheckout({ status: "saving", total: quote?.total ?? null });
    setError(null);
    try {
      type CloseResponse = { transaction: { id: string; total: string; change_due: string } };
      const result = await apiClient.post<CloseResponse>(`/transactions/${bill.id}/close`, {
        customer_id: pickedId,
        voucher_code: voucherCode ?? undefined,
        loyalty_points_to_redeem: points > 0 ? points : undefined,
        payments: payments
          .filter((p) => p.amount > 0)
          .map((p) => ({ payment_channel_id: p.payment_channel_id, amount: p.amount, is_receivable: p.is_receivable })),
        item_staff: staffLines.flatMap((line) => (line.served_by ? [{ item_id: line.key, staff_id: line.served_by }] : [])),
      });
      setCheckout({ status: "saved", total: result.transaction.total, change: result.transaction.change_due });
      onPaid(result.transaction.id, action);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menutup & membayar order.");
      setCheckout(null);
    }
  }

  // F5 = voucher, F9 = Simpan — sama dengan panel Bayar kasir. F5 juga dicegah
  // memuat ulang halaman (pembayaran yang sedang diisi akan hilang).
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "F9" && e.key !== "F5") return;
      e.preventDefault();
      if (voucherOpen || pickerOpen || submitting) return;
      if (e.key === "F5") setVoucherOpen(true);
      else void submit("save");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const statusCard =
    payments.length === 0 && settledByDeposit ? (
      <div className="flex items-center gap-3 rounded-xl border border-success/25 bg-success/10 px-4 py-2.5 text-sm">
        <CircleCheck className="h-5 w-5 shrink-0 text-success" />
        <span>
          <span className="font-semibold text-success">Sudah lunas dari DP.</span>{" "}
          <span className="text-muted-foreground">Tidak perlu pembayaran baru.</span>
        </span>
      </div>
    ) : payments.length === 0 ? (
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-border px-4 py-2.5 text-sm text-muted-foreground">
        <CircleDollarSign className="h-5 w-5 shrink-0" />
        Pilih metode pembayaran untuk melanjutkan.
      </div>
    ) : remaining > 0 ? (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-warning/25 bg-warning/10 px-4 py-2.5">
        <div className="leading-tight">
          <p className="text-sm font-semibold text-warning">Pembayaran kurang</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Diterima {formatCurrency(covered)}</p>
        </div>
        <span className="text-xl font-bold tabular-nums text-warning">{formatCurrency(remaining)}</span>
      </div>
    ) : (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-success/25 bg-success/10 px-4 py-2.5">
        <div className="flex items-center gap-2.5 leading-tight">
          <CircleCheck className="h-5 w-5 shrink-0 text-success" />
          <div>
            <p className="text-sm font-semibold text-success">{change > 0 ? "Kembalian" : "Lunas"}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Diterima {formatCurrency(covered)}</p>
          </div>
        </div>
        <span className={cn("font-bold tabular-nums text-success", change > 0 ? "text-2xl" : "text-base")}>
          {change > 0 ? formatCurrency(change) : "Tanpa kembalian"}
        </span>
      </div>
    );

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Pembayaran"
        description={
          checkout
            ? undefined
            : [title, `${billItemCount(bill)} barang`, customer ? customer.name : "Pelanggan umum"].join(" · ")
        }
        dismissible={!submitting}
        className="sm:max-w-lg md:h-[min(48rem,calc(100dvh-2rem))] md:max-h-[calc(100dvh-2rem)] md:max-w-4xl"
        bodyClassName="p-0 md:overflow-hidden"
      >
        {checkout && <CheckoutProgress state={checkout} />}
        {/* Disembunyikan, bukan dilepas: bila gagal, isian pembayaran kembali apa adanya. */}
        <div className={checkout ? "hidden" : "flex min-h-0 flex-col md:h-full md:flex-row"}>
          {/* Kiri: ringkasan order */}
          <aside className="hidden min-h-0 flex-col border-r border-border bg-muted/40 md:flex md:w-[42%]">
            <div className="flex items-center justify-between px-5 pb-2 pt-4">
              <p className="text-sm font-semibold">Ringkasan pesanan</p>
              <span className="text-xs tabular-nums text-muted-foreground">{billItemCount(bill)} barang</span>
            </div>
            <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-5">
              {bill.items.map((item) => {
                const options = itemOptionsLabel(item);
                return (
                  <li key={item.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{item.item_name_snapshot}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {formatQuantity(item.quantity)} × {formatCurrency(item.unit_price)}
                        {options ? ` · ${options}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-medium tabular-nums">{formatCurrency(item.subtotal)}</span>
                  </li>
                );
              })}
            </ul>
            <dl className="flex flex-col gap-1.5 border-t border-border px-5 py-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatCurrency(quote ? quote.subtotal : bill.subtotal)}</dd>
              </div>
              {quote && <DiscountLines quote={quote} />}
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Pajak &amp; biaya</dt>
                <dd className="tabular-nums">{quote ? formatCurrency(taxDisplay) : "…"}</dd>
              </div>
              {quote && Number(quote.rounding_adjustment) !== 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Pembulatan</dt>
                  <dd className="tabular-nums">{formatCurrency(quote.rounding_adjustment)}</dd>
                </div>
              )}
              <div className="mt-1 flex items-baseline justify-between border-t border-border pt-2.5">
                <dt className="font-semibold">Total</dt>
                <dd className="text-lg font-bold tabular-nums">{formatCurrency(total)}</dd>
              </div>
              {deposit > 0 && (
                <>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">DP diterima</dt>
                    <dd className="tabular-nums text-success">− {formatCurrency(deposit)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <dt className="font-semibold">Sisa tagihan</dt>
                    <dd className="font-bold tabular-nums">{formatCurrency(due)}</dd>
                  </div>
                </>
              )}
            </dl>
          </aside>

          {/* Kanan: pembayaran */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex flex-col gap-3.5 p-5 md:min-h-0 md:flex-1 md:overflow-y-auto md:overscroll-contain md:py-4">
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/15 bg-primary/5 px-5 py-3">
                <div className="leading-tight">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {deposit > 0 ? "Sisa tagihan" : "Total tagihan"}
                  </p>
                  {quoteLoading ? (
                    <p className="mt-0.5 text-xs text-muted-foreground">Menghitung ulang…</p>
                  ) : deposit > 0 ? (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Total {formatCurrency(total)} − DP {formatCurrency(deposit)}
                    </p>
                  ) : (
                    discountTotal > 0 && (
                      <p className="mt-0.5 text-xs font-semibold text-success">Total diskon {formatCurrency(discountTotal)}</p>
                    )
                  )}
                </div>
                <p className="text-3xl font-bold tracking-tight text-primary tabular-nums">{formatCurrency(due)}</p>
              </div>

              <StaffAssignmentNotice
                lines={staffLines}
                onChange={(key, staffId) => setStaff((current) => ({ ...current, [key]: staffId }))}
              />

              {/* Voucher & poin — dihitung saat order ditutup */}
              <div className="flex flex-col gap-2">
                {!bill.customer && (
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="flex min-h-10 items-center gap-2.5 rounded-xl border border-dashed border-border px-3 py-1.5 text-left text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {picked ? <UserRound aria-hidden className="h-4 w-4" /> : <UserPlus aria-hidden className="h-4 w-4" />}
                    <span className="min-w-0 flex-1 truncate">{picked ? (picked.name ?? "Tanpa nama") : "Pilih pelanggan"}</span>
                    <span className="text-xs font-semibold">{picked ? "Ganti" : "Opsional"}</span>
                  </button>
                )}
                <VoucherRow
                  code={voucherCode}
                  state={voucher}
                  shortcut="F5"
                  onOpen={() => setVoucherOpen(true)}
                  onRemove={() => setVoucherCode(null)}
                />
                {customer && customer.loyalty_points > 0 && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
                    <label htmlFor="bill-points" className="text-xs font-medium text-muted-foreground">
                      Tukar poin · saldo {customer.loyalty_points.toLocaleString("id-ID")}
                      {quote && quote.loyalty_points_redeemed > 0 && (
                        <span className="ml-1 text-success">= − {formatCurrency(quote.loyalty_discount)}</span>
                      )}
                    </label>
                    <input
                      id="bill-points"
                      type="number"
                      min={0}
                      max={customer.loyalty_points}
                      inputMode="numeric"
                      value={points || ""}
                      onChange={(e) => setPoints(Math.min(customer.loyalty_points, Math.max(0, Number(e.target.value) || 0)))}
                      placeholder="0"
                      className="h-9 w-24 rounded-lg border border-input bg-card px-2 text-right text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>
                )}
              </div>

              <section aria-labelledby="bill-pay-methods" className="flex flex-col gap-2">
                <p id="bill-pay-methods" className="text-sm font-semibold">
                  Metode pembayaran
                </p>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(6.25rem,1fr))] gap-2">
                  {channels.map((c) => (
                    <MethodTile
                      key={c.id}
                      icon={CHANNEL_ICONS[c.channel_type] ?? Wallet}
                      label={c.name}
                      selected={payments.some((p) => p.payment_channel_id === c.id && !p.is_receivable)}
                      onClick={() => handleSelectChannel(c)}
                    />
                  ))}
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

              {payments.length > 0 && (
                <section aria-label="Rincian pembayaran" className="flex flex-col gap-2">
                  {payments.map((p) => {
                    const Icon = p.is_receivable ? NotebookPen : (CHANNEL_ICONS[p.channel_type] ?? Wallet);
                    const isCash = p === cashPayment;
                    return (
                      <div key={p.key} className="flex flex-col gap-2 rounded-xl border border-border p-2.5">
                        <div className="flex items-center gap-3">
                          <span
                            className={cn(
                              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                              p.is_receivable ? "bg-warning/10 text-warning" : "bg-primary/10 text-primary",
                            )}
                          >
                            <Icon className="h-[18px] w-[18px]" />
                          </span>
                          <div className="min-w-0 flex-1 leading-tight">
                            <label htmlFor={`bill-pay-${p.key}`} className="block truncate text-sm font-medium">
                              {p.name}
                            </label>
                            <p className="text-xs text-muted-foreground">
                              {p.is_receivable ? "Dicatat sebagai piutang" : isCash ? "Uang diterima" : "Nominal dibayar"}
                            </p>
                          </div>
                          <div className="relative">
                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                              Rp
                            </span>
                            <MoneyInput
                              id={`bill-pay-${p.key}`}
                              autoFocus={p.key === focusKey}
                              onFocus={(e) => e.currentTarget.select()}
                              value={p.amount}
                              onValueChange={(amount) => update(p.key, amount)}
                              className="h-11 w-32 pl-9 text-right text-base font-semibold tabular-nums sm:w-40"
                              placeholder="0"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => remove(p.key)}
                            aria-label={`Hapus pembayaran ${p.name}`}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        {isCash && quickCash.length > 0 && (
                          <QuickCash amounts={quickCash} current={p.amount} onPick={handleQuickCash} />
                        )}
                      </div>
                    );
                  })}
                  {remaining > 0 && (
                    <p className="text-xs text-muted-foreground">
                      Sisa {formatCurrency(remaining)} — pilih metode lain di atas untuk bayar campuran.
                    </p>
                  )}
                </section>
              )}

              {payments.length === 0 && quickCash.length > 0 && (
                <section aria-label="Tunai cepat" className="flex flex-col gap-2">
                  <p className="text-xs font-medium text-muted-foreground">Tunai cepat — uang diterima</p>
                  <QuickCash amounts={quickCash} current={null} onPick={handleQuickCash} />
                </section>
              )}

              {statusCard}
            </div>

            <div className="sticky bottom-0 flex shrink-0 flex-col gap-2 border-t border-border bg-card p-5 md:static md:py-4">
              {blockingError && (
                <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">{blockingError}</p>
              )}
              {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
              <button
                type="button"
                disabled={!canSubmit}
                onClick={() => void submit("save")}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CircleCheck className="h-5 w-5" />
                {deposit > 0 ? <>Lunasi &amp; Selesaikan</> : <>Bayar &amp; Tutup Order</>}
                <Kbd className="hidden border-primary-foreground/30 bg-primary-foreground/10 text-primary-foreground md:inline-flex">
                  F9
                </Kbd>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" className="h-10 rounded-xl" disabled={!canSubmit} onClick={() => void submit("print")}>
                  <Printer className="h-4 w-4" />
                  Bayar &amp; Cetak
                </Button>
                <Button variant="outline" className="h-10 rounded-xl" disabled={!canSubmit} onClick={() => void submit("wa")}>
                  <MessageCircle className="h-4 w-4" />
                  Bayar &amp; WA
                </Button>
              </div>
            </div>
          </div>
        </div>
      </Modal>
      <CustomerPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        selection={{
          selected: picked ? { id: picked.id, name: picked.name ?? "Tanpa nama" } : null,
          onSelect: pickCustomer,
          createHint: "Langsung dipilih untuk order ini.",
          clearLabel: "Lepas pelanggan",
        }}
      />
      <VoucherModal
        open={open && voucherOpen}
        onClose={() => setVoucherOpen(false)}
        code={voucherCode}
        onChange={setVoucherCode}
        hasItems
        quote={quote}
        quoteLoading={quoteLoading}
        quoteError={quoteError}
        onPickCustomer={customer ? undefined : () => setPickerOpen(true)}
      />
    </>
  );
}
