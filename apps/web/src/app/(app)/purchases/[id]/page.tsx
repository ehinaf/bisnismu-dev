"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Check, MessageCircle, Pencil, Phone, PackageCheck, Wallet } from "lucide-react";
import { AttachmentsCard } from "@/components/purchases/attachments-card";
import { PaymentModal, RefundModal } from "@/components/purchases/payment-modal";
import { ReasonDialog } from "@/components/ui/reason-dialog";
import { ReturnModal } from "@/components/purchases/return-modal";
import { PurchaseOrderDocument } from "@/components/purchases/po-document";
import { ReceiveModal } from "@/components/purchases/receive-modal";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import { SkeletonCard } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { multiplyMoney } from "@/lib/money";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import {
  canCancelOrder,
  canCloseOrder,
  canPayOrder,
  canReceiveOrder,
  closedShort,
  dateTime,
  dueLabel,
  lineName,
  lineRemaining,
  lineReturnable,
  lineTotal,
  lineUnit,
  outstanding,
  PAYMENT_METHODS,
  PAYMENT_STATE,
  paymentState,
  PO_STATUS,
  PO_STEPS,
  purchaseOrderMessage,
  shortDate,
  waitingDays,
} from "@/lib/purchases";
import { formatQuantity } from "@/lib/stock";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import { toWhatsAppNumber, whatsAppLink } from "@/lib/whatsapp";
import type { Business, PurchaseOrderDetail, PurchasePayment } from "@/lib/types";

const LIST_HREF = "/purchases";
const CARD = "rounded-2xl border border-border bg-card";

export default function PurchaseOrderPage() {
  const ready = useManagementGuard();
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState<PurchaseOrderDetail | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<
    | { kind: "receive" | "pay" | "cancel" | "close" | "return" | "refund" }
    | { kind: "cancel-payment"; payment: PurchasePayment }
    | null
  >(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setOrder(await apiClient.get<PurchaseOrderDetail>(`/procurement/purchase-orders/${id}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat purchase order.");
    }
  }, [id]);

  useEffect(() => {
    if (!ready) return;
    void load();
    apiClient
      .get<Business>("/tenant/business")
      .then(setBusiness)
      .catch(() => undefined);
  }, [ready, load]);

  if (!ready) return null;

  if (error && !order) {
    return (
      <Page width="full">
        <PageHeader title="Purchase order" backHref={LIST_HREF} backLabel="Pembelian" />
        <ErrorBanner message={error} onRetry={() => void load()} />
      </Page>
    );
  }

  if (!order) {
    return (
      <Page width="full">
        <PageHeader title="Purchase order" backHref={LIST_HREF} backLabel="Pembelian" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <SkeletonCard rows={6} />
          <SkeletonCard rows={5} />
        </div>
      </Page>
    );
  }

  const po = order;
  const status = PO_STATUS[po.status];
  const pay = paymentState(po);
  const phone = toWhatsAppNumber(po.supplier?.phone);
  const message = purchaseOrderMessage(po, business);
  const waiting = waitingDays(po);

  async function markOrdered(sendWhatsApp: boolean) {
    // Jendela WhatsApp dibuka langsung dari klik supaya tidak diblokir browser.
    if (sendWhatsApp) window.open(whatsAppLink(message, po.supplier?.phone), "_blank", "noopener");
    setBusy(true);
    try {
      await apiClient.post(`/procurement/purchase-orders/${po.id}/order`);
      toast.success(sendWhatsApp ? "PO dikirim ke WhatsApp dan ditandai dipesan." : "PO ditandai sudah dipesan.");
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal memperbarui PO.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelOrder() {
    setBusy(true);
    try {
      await apiClient.post(`/procurement/purchase-orders/${po.id}/cancel`);
      toast.success(`${po.po_number} dibatalkan.`);
      setDialog(null);
      await load();
    } catch (err) {
      setDialog(null);
      toast.error(err instanceof ApiError ? err.message : "Gagal membatalkan PO.");
    } finally {
      setBusy(false);
    }
  }

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      toast.success("Pesan PO disalin — tempel di chat supplier.");
    } catch {
      toast.error("Gagal menyalin pesan.");
    }
  }

  const menu: RowMenuItem[] = [
    { label: "Cetak / simpan PDF", onSelect: () => window.print() },
    { label: "Salin pesan untuk supplier", onSelect: () => void copyMessage() },
    ...(po.status !== "draft" && po.status !== "cancelled" && phone
      ? [{ label: "Kirim ulang lewat WhatsApp", onSelect: () => window.open(whatsAppLink(message, phone), "_blank", "noopener") }]
      : []),
    ...(canCloseOrder(po) ? [{ label: "Tutup PO (sisa tidak datang)", onSelect: () => setDialog({ kind: "close" }) }] : []),
    ...((po.status === "partially_received" || po.status === "received") && po.items.some((l) => lineReturnable(l) > 0)
      ? [{ label: "Retur barang ke supplier", onSelect: () => setDialog({ kind: "return" }) }]
      : []),
    ...(canCancelOrder(po)
      ? [
          {
            label: "Batalkan PO",
            destructive: true,
            onSelect: () =>
              Number(po.amount_paid) > 0
                ? toast.error("PO ini sudah dibayar sebagian. Batalkan dulu pembayarannya di bagian Pembayaran.")
                : setDialog({ kind: "cancel" }),
          },
        ]
      : []),
  ];

  const actions = (
    <>
      {po.status === "draft" && (
        <>
          <Link href={`/purchases/${po.id}/edit`} className={buttonVariants({ variant: "outline" })}>
            <Pencil className="h-4 w-4" /> Ubah
          </Link>
          {phone ? (
            <>
              <Button variant="outline" disabled={busy} onClick={() => void markOrdered(false)}>
                Tandai dipesan
              </Button>
              <Button disabled={busy} onClick={() => void markOrdered(true)}>
                <MessageCircle className="h-4 w-4" /> Kirim ke supplier
              </Button>
            </>
          ) : (
            <Button disabled={busy} onClick={() => void markOrdered(false)}>
              <Check className="h-4 w-4" /> Tandai dipesan
            </Button>
          )}
        </>
      )}
      {canPayOrder(po) && (
        <Button variant={canReceiveOrder(po) ? "outline" : "default"} onClick={() => setDialog({ kind: "pay" })}>
          <Wallet className="h-4 w-4" /> Catat pembayaran
        </Button>
      )}
      {canReceiveOrder(po) && (
        <Button onClick={() => setDialog({ kind: "receive" })}>
          <PackageCheck className="h-4 w-4" /> Terima barang
        </Button>
      )}
      <RowMenu label={`Aksi lain ${po.po_number}`} items={menu} />
    </>
  );

  return (
    <Page width="full" className="print:max-w-none print:p-0">
      <div className="no-print flex flex-col gap-6">
        <PageHeader
          title={po.po_number}
          description={`${po.supplier?.name ?? "Tanpa supplier"} · ${po.outlet.name}`}
          backHref={LIST_HREF}
          backLabel="Pembelian"
          action={actions}
        />

        {po.status === "draft" && !phone && (
          <p className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
            {po.supplier
              ? `${po.supplier.name} belum punya nomor WhatsApp — kirim PO lewat Cetak / simpan PDF atau salin pesannya, lalu tandai dipesan.`
              : "PO tanpa supplier: belanja langsung, lalu tandai dipesan dan catat penerimaannya."}
          </p>
        )}
        {po.status === "cancelled" && (
          <p className="rounded-xl border border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
            PO ini dibatalkan — tidak ada stok yang bertambah.
          </p>
        )}
        {closedShort(po) && (
          <p className="rounded-xl border border-info/30 bg-info/10 px-4 py-3 text-sm text-info">
            Ditutup dengan sisa yang tidak datang{po.close_reason ? `: ${po.close_reason}` : ""}. Tagihan hanya menghitung
            barang yang diterima.
          </p>
        )}
        {pay === "overpaid" && (
          <p className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
            Lebih bayar {formatCurrency(-outstanding(po))} karena tagihan turun (retur, harga nota lebih murah, atau sisa
            tidak datang). Catat uang kembali saat supplier mengembalikannya, atau batalkan pembayaran yang salah.
          </p>
        )}

        {po.status !== "cancelled" && <Progress order={po} />}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="flex min-w-0 flex-col gap-6">
            <LinesCard order={po} />
            <ReceiptsCard order={po} />
          </div>

          <aside className="flex flex-col gap-6 lg:sticky lg:top-4">
            <section aria-labelledby="po-pay-title" className={cn(CARD, "p-4 sm:p-5")}>
              <div className="flex items-center justify-between gap-2">
                <h2 id="po-pay-title" className="text-base font-semibold">
                  Pembayaran
                </h2>
                {pay && <Badge variant={PAYMENT_STATE[pay].variant}>{PAYMENT_STATE[pay].label}</Badge>}
              </div>
              <dl className="mt-3 flex flex-col gap-1.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Tagihan</dt>
                  <dd className="tabular-nums">{formatCurrency(po.total_amount)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Sudah dibayar</dt>
                  <dd className="tabular-nums">{formatCurrency(po.amount_paid)}</dd>
                </div>
                <div className="flex justify-between gap-3 border-t border-border pt-1.5 font-semibold">
                  <dt>Sisa</dt>
                  <dd className="tabular-nums">{formatCurrency(Math.max(0, outstanding(po)))}</dd>
                </div>
              </dl>
              {dueLabel(po) && (
                <p className={cn("mt-2 text-xs", pay === "overdue" ? "text-destructive" : "text-muted-foreground")}>
                  {dueLabel(po)}
                </p>
              )}
              {po.status === "draft" && (
                <p className="mt-2 text-xs text-muted-foreground">Pembayaran bisa dicatat setelah PO dipesan.</p>
              )}
              {po.status === "ordered" || po.status === "partially_received" ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Tagihan masih perkiraan — mengikuti harga nota saat barang diterima.
                </p>
              ) : null}

              {po.payments.length > 0 && (
                <ul className="mt-4 flex flex-col divide-y divide-border border-t border-border">
                  {po.payments.map((p) => (
                    <li key={p.id} className={cn("flex items-start gap-3 py-2.5 text-sm", p.deleted_at && "opacity-60")}>
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            "block font-medium tabular-nums",
                            p.deleted_at && "line-through",
                            Number(p.amount) < 0 && "text-success",
                          )}
                        >
                          {Number(p.amount) < 0 ? `Uang kembali ${formatCurrency(-Number(p.amount))}` : formatCurrency(p.amount)}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {p.paid_from_drawer
                            ? Number(p.amount) < 0
                              ? "Tunai ke laci"
                              : "Tunai dari laci"
                            : PAYMENT_METHODS[p.method]}{" "}
                          · {dateTime(p.paid_at)}
                          {p.creator && ` · ${p.creator.name}`}
                        </span>
                        {p.notes && <span className="block text-xs text-muted-foreground">{p.notes}</span>}
                        {p.deleted_at && (
                          <span className="block text-xs text-destructive">Dibatalkan: {p.cancel_reason}</span>
                        )}
                      </span>
                      {!p.deleted_at && (
                        <RowMenu
                          label={`Aksi pembayaran ${formatCurrency(p.amount)}`}
                          items={[
                            {
                              label: Number(p.amount) < 0 ? "Batalkan catatan uang kembali" : "Batalkan pembayaran",
                              destructive: true,
                              onSelect: () => setDialog({ kind: "cancel-payment", payment: p }),
                            },
                          ]}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canPayOrder(po) && (
                <Button className="mt-4 w-full" variant="outline" onClick={() => setDialog({ kind: "pay" })}>
                  <Wallet className="h-4 w-4" /> Catat pembayaran
                </Button>
              )}
              {pay === "overpaid" && (
                <Button className="mt-4 w-full" variant="outline" onClick={() => setDialog({ kind: "refund" })}>
                  <Wallet className="h-4 w-4" /> Catat uang kembali
                </Button>
              )}
            </section>

            {po.status !== "cancelled" || po.attachments.length > 0 ? (
              <AttachmentsCard order={po} onChanged={() => void load()} className={cn(CARD, "p-4 sm:p-5")} />
            ) : null}

            <section aria-labelledby="po-supplier-title" className={cn(CARD, "p-4 sm:p-5")}>
              <h2 id="po-supplier-title" className="text-base font-semibold">
                Supplier
              </h2>
              {po.supplier ? (
                <div className="mt-3 flex flex-col gap-1 text-sm">
                  <p className="font-medium">{po.supplier.name}</p>
                  {po.supplier.contact_person && <p className="text-muted-foreground">{po.supplier.contact_person}</p>}
                  {po.supplier.phone && <p className="text-muted-foreground">{po.supplier.phone}</p>}
                  {po.supplier.email && <p className="text-muted-foreground">{po.supplier.email}</p>}
                  {po.supplier.address && <p className="text-muted-foreground">{po.supplier.address}</p>}
                  {po.supplier.phone && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {phone && (
                        <a
                          href={whatsAppLink(`Halo ${po.supplier.contact_person || po.supplier.name}, terkait ${po.po_number}: `, po.supplier.phone)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          <MessageCircle className="h-4 w-4" /> WhatsApp
                        </a>
                      )}
                      <a href={`tel:${po.supplier.phone}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                        <Phone className="h-4 w-4" /> Telepon
                      </a>
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">Tanpa supplier (belanja langsung).</p>
              )}
            </section>

            <section aria-labelledby="po-info-title" className={cn(CARD, "p-4 sm:p-5")}>
              <h2 id="po-info-title" className="text-base font-semibold">
                Info
              </h2>
              <dl className="mt-3 flex flex-col gap-1.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Status</dt>
                  <dd>
                    <Badge variant={status.variant}>{status.label}</Badge>
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Outlet tujuan</dt>
                  <dd className="text-right">{po.outlet.name}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Dibuat</dt>
                  <dd className="text-right">
                    {shortDate(po.created_at)}
                    {po.creator && ` · ${po.creator.name}`}
                  </dd>
                </div>
                {waiting !== null && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Menunggu barang</dt>
                    <dd className={cn("text-right", waiting >= 7 && "text-warning")}>
                      {waiting === 0 ? "Sejak hari ini" : `${waiting} hari`}
                    </dd>
                  </div>
                )}
                {po.due_date && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Jatuh tempo</dt>
                    <dd className="text-right">{shortDate(po.due_date.slice(0, 10))}</dd>
                  </div>
                )}
              </dl>
              {po.notes && (
                <div className="mt-3 border-t border-border pt-3 text-sm">
                  <p className="text-xs font-medium text-muted-foreground">Catatan untuk supplier</p>
                  <p className="mt-0.5 whitespace-pre-line">{po.notes}</p>
                </div>
              )}
            </section>
          </aside>
        </div>
      </div>

      <PurchaseOrderDocument order={po} business={business} className="hidden print:block" />

      {dialog?.kind === "receive" && (
        <ReceiveModal order={po} onSaved={() => void load()} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "pay" && <PaymentModal order={po} onSaved={() => void load()} onClose={() => setDialog(null)} />}
      {dialog?.kind === "refund" && <RefundModal order={po} onSaved={() => void load()} onClose={() => setDialog(null)} />}
      {dialog?.kind === "return" && <ReturnModal order={po} onSaved={() => void load()} onClose={() => setDialog(null)} />}
      {dialog?.kind === "close" && (
        <ReasonDialog
          title="Tutup PO dengan sisa?"
          description={`Barang yang belum datang tidak akan ditunggu lagi. Tagihan ${po.po_number} menjadi nilai barang yang sudah diterima saja.`}
          label="Alasan"
          placeholder="mis. Supplier kehabisan stok"
          confirmLabel="Tutup PO"
          onConfirm={async (reason) => {
            await apiClient.post(`/procurement/purchase-orders/${po.id}/close`, { reason });
            toast.success(`${po.po_number} ditutup.`);
            await load();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "cancel-payment" && (
        <ReasonDialog
          title={Number(dialog.payment.amount) < 0 ? "Batalkan catatan uang kembali?" : "Batalkan pembayaran?"}
          description={
            Number(dialog.payment.amount) < 0
              ? `Catatan uang kembali ${formatCurrency(-Number(dialog.payment.amount))} dihapus dari ${po.po_number}.${
                  dialog.payment.paid_from_drawer ? " Uangnya dikeluarkan lagi dari laci bila shift-nya masih buka." : ""
                }`
              : `Pembayaran ${formatCurrency(dialog.payment.amount)} dihapus dari ${po.po_number} dan sisa tagihan bertambah lagi.${
                  dialog.payment.paid_from_drawer ? " Uangnya dikembalikan ke laci bila shift-nya masih buka." : ""
                }`
          }
          label="Alasan pembatalan"
          placeholder="mis. Salah nominal"
          confirmLabel="Batalkan pembayaran"
          destructive
          onConfirm={async (reason) => {
            await apiClient.post(`/procurement/purchase-orders/${po.id}/payments/${dialog.payment.id}/cancel`, { reason });
            toast.success("Pembayaran dibatalkan.");
            await load();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      <ConfirmDialog
        open={dialog?.kind === "cancel"}
        title="Batalkan purchase order?"
        description={`${po.po_number} akan ditandai dibatalkan dan tidak bisa dipesan lagi.`}
        confirmLabel="Batalkan PO"
        destructive
        busy={busy}
        onConfirm={() => void cancelOrder()}
        onClose={() => setDialog(null)}
      />
    </Page>
  );
}

function Progress({ order }: { order: PurchaseOrderDetail }) {
  const currentIndex = PO_STEPS.findIndex((s) => s.status === order.status);
  const firstReceipt = order.receipts[order.receipts.length - 1]?.received_at ?? null;
  const dates: Record<string, string | null> = {
    draft: order.created_at,
    ordered: order.ordered_at,
    partially_received: firstReceipt,
    received: order.received_at,
  };
  // Langsung diterima penuh → langkah "sebagian" dilewati.
  const steps = PO_STEPS.filter(
    (s) => s.status !== "partially_received" || order.status === "partially_received" || order.receipts.length > 1 || closedShort(order),
  );
  const totalLines = order.items.length;
  const done = order.items.filter((l) => lineRemaining(l) === 0).length;

  return (
    <section aria-label="Alur PO" className={cn(CARD, "p-4 sm:p-5")}>
      <ol className="grid gap-3 sm:flex sm:items-start sm:gap-0">
        {steps.map((step, i) => {
          const index = PO_STEPS.findIndex((s) => s.status === step.status);
          const reached = index <= currentIndex;
          const current = step.status === order.status;
          return (
            <li key={step.status} className="flex items-center gap-3 sm:flex-1 sm:flex-col sm:items-start sm:gap-2">
              <div className="flex items-center gap-3 sm:w-full">
                <span
                  aria-hidden
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                    reached ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground",
                  )}
                >
                  {reached && !current ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                {i < steps.length - 1 && (
                  <span aria-hidden className={cn("hidden h-0.5 flex-1 rounded-full sm:block", index < currentIndex ? "bg-primary" : "bg-border")} />
                )}
              </div>
              <div className="sm:pr-3">
                <p className={cn("text-sm font-medium", !reached && "text-muted-foreground")}>
                  {step.label}
                  {current && <span className="sr-only"> (status sekarang)</span>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {dates[step.status] ? dateTime(dates[step.status]!) : reached ? "—" : "Belum"}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      {(order.status === "ordered" || order.status === "partially_received") && (
        <div className="mt-4 flex flex-col gap-1.5 border-t border-border pt-3">
          <p className="text-xs text-muted-foreground">
            {done} dari {totalLines} barang lengkap diterima
          </p>
          <div
            role="progressbar"
            aria-label="Barang lengkap diterima"
            aria-valuemin={0}
            aria-valuemax={totalLines}
            aria-valuenow={done}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${(done / Math.max(totalLines, 1)) * 100}%` }} />
          </div>
        </div>
      )}
    </section>
  );
}

function LinesCard({ order }: { order: PurchaseOrderDetail }) {
  const tracking = order.status !== "draft" && order.status !== "cancelled";
  const short = closedShort(order);
  const cols = tracking ? "md:grid-cols-[minmax(0,1fr)_11rem_8rem]" : "md:grid-cols-[minmax(0,1fr)_8rem]";
  return (
    <section aria-labelledby="po-lines-title" className={CARD}>
      <h2 id="po-lines-title" className="px-4 pt-4 text-base font-semibold sm:px-5">
        Barang <span className="font-normal text-muted-foreground">({order.items.length})</span>
      </h2>
      <div
        aria-hidden
        className={cn(
          "mt-3 hidden gap-4 border-y border-border bg-muted/40 px-5 py-2 text-xs font-medium text-muted-foreground md:grid",
          cols,
        )}
      >
        <span>Barang</span>
        {tracking && <span>Diterima</span>}
        <span className="text-right">Subtotal</span>
      </div>
      <ul className="mt-3 divide-y divide-border border-t border-border md:mt-0 md:border-t-0">
        {order.items.map((line) => {
          const unit = lineUnit(line);
          const received = Number(line.quantity_received);
          const ordered = Number(line.quantity_ordered);
          const complete = lineRemaining(line) === 0;
          const cut = short && !complete;
          // PO ditutup dengan sisa: yang ditagih hanya yang diterima.
          const returnedQty = Number(line.quantity_returned ?? 0);
          // Ditutup dengan sisa: hanya yang diterima ditagih; retur mengurangi.
          const billedQty = (cut ? received : ordered) - returnedQty;
          const subtotal = cut || returnedQty > 0 ? multiplyMoney(line.unit_cost, billedQty) : lineTotal(line);
          return (
            <li
              key={line.id}
              className={cn("grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 px-4 py-3 text-sm md:items-center md:px-5", cols)}
            >
              <span className="min-w-0">
                <span className="block font-medium">{lineName(line)}</span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {formatQuantity(ordered)} {unit} × {formatCurrency(line.unit_cost)}
                </span>
              </span>
              {tracking && (
                <span className="col-span-2 row-start-2 flex items-center gap-2 md:col-span-1 md:row-start-auto">
                  <span aria-hidden className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-muted">
                    <span
                      className={cn("block h-full rounded-full", complete ? "bg-success" : "bg-primary")}
                      style={{ width: `${Math.min(100, (received / Math.max(ordered, 0.001)) * 100)}%` }}
                    />
                  </span>
                  <span className={cn("text-xs tabular-nums", complete ? "text-success" : cut ? "text-info" : "text-muted-foreground")}>
                    {formatQuantity(received)}/{formatQuantity(ordered)}
                    {complete ? " lengkap" : cut ? " · ditutup" : ""}
                    {returnedQty > 0 && <span className="text-destructive"> · {formatQuantity(returnedQty)} diretur</span>}
                  </span>
                </span>
              )}
              <span className="col-start-2 row-start-1 text-right font-semibold tabular-nums md:col-start-auto md:row-start-auto">
                {formatCurrency(subtotal)}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex justify-between gap-3 border-t border-border px-4 py-3 text-sm sm:px-5">
        <span className="text-muted-foreground">
          {order.status === "received" ? "Tagihan" : order.status === "partially_received" ? "Perkiraan tagihan" : "Total"}
        </span>
        <span className="text-base font-semibold tabular-nums">{formatCurrency(order.total_amount)}</span>
      </div>
    </section>
  );
}

function ReceiptsCard({ order }: { order: PurchaseOrderDetail }) {
  if (order.status === "draft" || order.status === "cancelled") return null;
  const byId = new Map(order.items.map((l) => [l.id, l]));
  return (
    <section aria-labelledby="po-receipts-title" className={cn(CARD, "p-4 sm:p-5")}>
      <h2 id="po-receipts-title" className="text-base font-semibold">
        {order.receipts.some((r) => r.kind === "return") ? "Riwayat penerimaan & retur" : "Riwayat penerimaan"}
      </h2>
      {order.receipts.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Belum ada barang yang diterima. Catat lewat <span className="font-medium text-foreground">Terima barang</span>{" "}
          saat kiriman datang — boleh bertahap.
        </p>
      ) : (
        <ol className="mt-3 flex flex-col gap-4">
          {order.receipts.map((receipt) => (
            <li key={`${receipt.kind}-${receipt.received_at}`} className="flex gap-3">
              <span
                aria-hidden
                className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", receipt.kind === "return" ? "bg-destructive" : "bg-primary")}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  {receipt.kind === "return" && <span className="text-destructive">Retur · </span>}
                  {dateTime(receipt.received_at)}
                  {receipt.by && <span className="font-normal text-muted-foreground"> · {receipt.by.name}</span>}
                </p>
                <ul className="mt-1 flex flex-col gap-0.5 text-sm text-muted-foreground">
                  {receipt.lines.map((r, i) => {
                    const line = r.purchase_order_item_id ? byId.get(r.purchase_order_item_id) : undefined;
                    return (
                      <li key={`${r.purchase_order_item_id}-${i}`} className="flex justify-between gap-3">
                        <span className="min-w-0 truncate">
                          {line ? lineName(line) : "Barang"} — {formatQuantity(r.quantity)} {line ? lineUnit(line) : ""}
                        </span>
                        {r.unit_cost && <span className="shrink-0 tabular-nums">@ {formatCurrency(r.unit_cost)}</span>}
                      </li>
                    );
                  })}
                </ul>
                {receipt.reason && <p className="mt-0.5 text-xs text-muted-foreground">Alasan: {receipt.reason}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
