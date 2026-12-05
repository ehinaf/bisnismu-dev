"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  CalendarClock,
  Check,
  CircleCheck,
  FileText,
  MapPin,
  MessageCircle,
  Pencil,
  ReceiptText,
  Store,
  Truck,
  Wallet,
  XCircle,
} from "lucide-react";
import { BillPaymentModal } from "@/components/orders/bill-payment-modal";
import { VoidDialog } from "@/components/pos/void-dialog";
import { DepositModal } from "@/components/preorders/deposit-modal";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import type { AuthUser } from "@/lib/auth";
import { isCommissionable } from "@/lib/cart-lines";
import { formatCurrency } from "@/lib/format";
import { itemOptionsLabel } from "@/lib/held-orders";
import { MANAGEMENT_ROLES, useRoleGuard } from "@/lib/hooks/use-management-guard";
import { PERMISSIONS, usePermissions } from "@/lib/hooks/use-permissions";
import { addMoney } from "@/lib/money";
import {
  closedLabel,
  depositPercent,
  fullScheduleLabel,
  isOverdue,
  PREORDER_STAGES,
  stageLabel,
} from "@/lib/preorders";
import { formatQuantity } from "@/lib/stock";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import { whatsAppLink } from "@/lib/whatsapp";
import type { CatalogItem, OpenBillTransaction, PaymentChannel, PreorderDetail, PreorderStage } from "@/lib/types";

const ROLES: ReadonlyArray<AuthUser["role"]> = [...MANAGEMENT_ROLES, "cashier", "staff"];

function waMessage(order: PreorderDetail) {
  const lines = [
    `Halo ${order.customer?.name ?? ""}, berikut rincian pesanan ${order.transaction_number}:`,
    `Jadwal: ${fullScheduleLabel(order.scheduled_at)} (${order.order_type === "delivery" ? "diantar" : "diambil"})`,
    ...order.items.map((i) => `- ${i.item_name_snapshot}${i.variant_name_snapshot ? ` ${i.variant_name_snapshot}` : ""} ×${formatQuantity(i.quantity)}`),
    `Total: ${formatCurrency(order.total)}`,
  ];
  if (Number(order.deposit_total) > 0) lines.push(`DP diterima: ${formatCurrency(order.deposit_total)}`);
  if (order.status === "open") lines.push(`Sisa tagihan: ${formatCurrency(order.amount_due)}`);
  lines.push("Terima kasih.");
  return lines.join("\n");
}

export default function PreorderDetailPage() {
  const role = useRoleGuard(ROLES);
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const settings = useBusinessSettings();
  const permissions = usePermissions();
  const [order, setOrder] = useState<PreorderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [channels, setChannels] = useState<PaymentChannel[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [depositOpen, setDepositOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [stageSaving, setStageSaving] = useState<PreorderStage | null>(null);

  const load = useCallback(() => {
    apiClient
      .get<PreorderDetail>(`/preorders/${id}`)
      .then((data) => {
        setOrder(data);
        setError(null);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat pesanan."));
  }, [id]);

  useEffect(() => {
    load();
    apiClient
      .get<PaymentChannel[]>("/tenant/payment-channels")
      .then((rows) => setChannels(rows.filter((c) => c.is_active)))
      .catch(() => setChannels([]));
    apiClient
      .get<CatalogItem[]>("/catalog/items")
      .then(setCatalog)
      .catch(() => setCatalog([]));
  }, [load]);

  const commissionableItemIds = useMemo(() => new Set(catalog.filter(isCommissionable).map((i) => i.id)), [catalog]);

  if (!role) return null;
  const canSell = role !== "staff";
  const canVoid = !!permissions?.includes(PERMISSIONS.VOID_TRANSACTION);

  async function setStage(stage: PreorderStage) {
    if (!order || stage === order.preorder_stage) return;
    setStageSaving(stage);
    try {
      setOrder(await apiClient.patch<PreorderDetail>(`/preorders/${order.id}/stage`, { stage }));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mengubah tahap.");
    } finally {
      setStageSaving(null);
    }
  }

  if (error) {
    return (
      <Page width="wide">
        <PageHeader title="Pesanan" backHref="/preorders" backLabel="Pesanan" />
        <ErrorBanner message={error} onRetry={load} />
      </Page>
    );
  }
  if (!order) {
    return (
      <Page width="full">
        <SkeletonRegion label="Memuat pesanan">
          <Skeleton className="h-8 w-64" />
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <Skeleton className="h-96 rounded-2xl" />
            <Skeleton className="h-72 rounded-2xl" />
          </div>
        </SkeletonRegion>
      </Page>
    );
  }

  const open = order.status === "open";
  const late = isOverdue(order);
  const closed = closedLabel(order.status);
  const deposits = order.payments.filter((p) => p.is_deposit);
  const settlement = order.payments.filter((p) => !p.is_deposit);
  const percent = depositPercent(order);
  const taxes = addMoney(order.tax_total, order.service_charge_total);
  const TypeIcon = order.order_type === "delivery" ? Truck : Store;

  return (
    <Page width="full">
      <PageHeader
        title={`Pesanan ${order.transaction_number}`}
        description={`${order.customer?.name ?? "Tanpa pelanggan"} · ${order.outlet.name}`}
        backHref="/preorders"
        backLabel="Pesanan"
        action={
          <>
            {order.customer?.phone && (
              <a
                href={whatsAppLink(waMessage(order), order.customer.phone)}
                target="_blank"
                rel="noreferrer"
                className={cn(buttonVariants({ variant: "outline" }), "rounded-lg")}
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>
            )}
            <Link href={`/preorders/${order.id}/invoice`} className={cn(buttonVariants({ variant: "outline" }), "rounded-lg")}>
              <FileText className="h-4 w-4" /> Invoice
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Jadwal & pengiriman */}
          <section className="grid gap-4 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
            <div className="flex gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <CalendarClock aria-hidden className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Jadwal {order.order_type === "delivery" ? "antar" : "ambil"}</p>
                <p className={cn("font-semibold", late && "text-destructive")}>{fullScheduleLabel(order.scheduled_at)}</p>
                {late && <p className="text-xs text-destructive">Sudah lewat jadwal — selesaikan bila sudah diserahkan.</p>}
              </div>
            </div>
            <div className="flex gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                {order.order_type === "delivery" ? <MapPin aria-hidden className="h-5 w-5" /> : <TypeIcon aria-hidden className="h-5 w-5" />}
              </span>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{order.order_type === "delivery" ? "Diantar ke" : "Diambil sendiri di"}</p>
                <p className="whitespace-pre-line font-medium">
                  {order.order_type === "delivery" ? order.delivery_address : order.outlet.name}
                </p>
                {order.customer?.phone && <p className="text-xs text-muted-foreground">{order.customer.phone}</p>}
              </div>
            </div>
            {order.notes && (
              <p className="rounded-xl bg-muted/50 px-3 py-2 text-sm sm:col-span-2">
                <span className="font-medium">Catatan: </span>
                {order.notes}
              </p>
            )}
          </section>

          {/* Isi pesanan */}
          <section className="rounded-2xl border border-border bg-card">
            <header className="flex items-baseline justify-between border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold">Isi pesanan</h2>
              <span className="text-xs text-muted-foreground">{order.items.length} baris</span>
            </header>
            <ul className="divide-y divide-border">
              {order.items.map((item) => {
                const options = itemOptionsLabel(item);
                return (
                  <li key={item.id} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium">{item.item_name_snapshot}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatQuantity(item.quantity)} × {formatCurrency(item.unit_price)}
                        {options ? ` · ${options}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-medium tabular-nums">{formatCurrency(item.subtotal)}</span>
                  </li>
                );
              })}
            </ul>
            <dl className="flex flex-col gap-1.5 border-t border-border px-4 py-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatCurrency(order.subtotal)}</dd>
              </div>
              {Number(order.discount_total) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Diskon</dt>
                  <dd className="tabular-nums text-success">− {formatCurrency(order.discount_total)}</dd>
                </div>
              )}
              {taxes > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Pajak &amp; biaya</dt>
                  <dd className="tabular-nums">{formatCurrency(taxes)}</dd>
                </div>
              )}
              {Number(order.delivery_fee) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Ongkos kirim</dt>
                  <dd className="tabular-nums">{formatCurrency(order.delivery_fee)}</dd>
                </div>
              )}
              {Number(order.rounding_adjustment) !== 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Pembulatan</dt>
                  <dd className="tabular-nums">{formatCurrency(order.rounding_adjustment)}</dd>
                </div>
              )}
              <div className="mt-1 flex items-baseline justify-between border-t border-border pt-2">
                <dt className="font-semibold">Total{open ? " (perkiraan)" : ""}</dt>
                <dd className="text-lg font-bold tabular-nums">{formatCurrency(order.total)}</dd>
              </div>
            </dl>
          </section>

          {/* Pembayaran */}
          <section className="rounded-2xl border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold">Pembayaran</h2>
            </header>
            {order.payments.length === 0 ? (
              <p className="px-4 py-4 text-sm text-muted-foreground">Belum ada pembayaran.</p>
            ) : (
              <ul className="divide-y divide-border">
                {[...deposits, ...settlement].map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-medium">
                        {p.is_deposit ? "DP" : p.is_receivable ? "Kasbon" : "Pelunasan"} · {p.channel_name_snapshot}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(p.paid_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                        {p.receiver ? ` · diterima ${p.receiver.name}` : ""}
                        {p.reference_number ? ` · ref ${p.reference_number}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-medium tabular-nums">{formatCurrency(p.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
            {order.status === "void" && deposits.length > 0 && (
              <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
                DP dikembalikan saat pesanan dibatalkan (DP tunai keluar dari laci yang sedang buka).
              </p>
            )}
          </section>
        </div>

        {/* Status & aksi */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-4">
          <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
            {open ? (
              <>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Sisa tagihan</p>
                  <p className="mt-0.5 text-3xl font-bold tracking-tight tabular-nums">{formatCurrency(order.amount_due)}</p>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, percent)}%` }} />
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {Number(order.deposit_total) > 0
                      ? `DP ${formatCurrency(order.deposit_total)} (${percent}%) dari total ${formatCurrency(order.total)}`
                      : `Belum ada DP · total ${formatCurrency(order.total)}`}
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  <p className="text-sm font-semibold">Tahap pengerjaan</p>
                  <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Tahap pengerjaan">
                    {PREORDER_STAGES.map((stage) => {
                      const selected = (order.preorder_stage ?? "pending") === stage.value;
                      return (
                        <button
                          key={stage.value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={stageSaving !== null}
                          onClick={() => void setStage(stage.value)}
                          className={cn(
                            "flex h-10 items-center justify-center gap-1 rounded-xl border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            selected ? "border-primary bg-primary/5 text-primary ring-1 ring-primary" : "border-border text-muted-foreground hover:border-primary/40",
                          )}
                        >
                          {selected && <Check aria-hidden className="h-3.5 w-3.5" />}
                          {stage.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {PREORDER_STAGES.find((s) => s.value === (order.preorder_stage ?? "pending"))?.hint}
                  </p>
                </div>

                {canSell && (
                  <div className="flex flex-col gap-2">
                    <Button size="lg" className="h-12 rounded-xl" onClick={() => setPayOpen(true)}>
                      <CircleCheck className="h-5 w-5" /> Selesaikan &amp; lunasi
                    </Button>
                    <div className="grid grid-cols-2 gap-2">
                      <Button variant="outline" className="rounded-xl" disabled={Number(order.amount_due) <= 0} onClick={() => setDepositOpen(true)}>
                        <Wallet className="h-4 w-4" /> Terima DP
                      </Button>
                      <Link href={`/preorders/${order.id}/edit`} className={cn(buttonVariants({ variant: "outline" }), "rounded-xl")}>
                        <Pencil className="h-4 w-4" /> Ubah
                      </Link>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Selesaikan saat pesanan diserahkan — stok bahan baru dipotong saat itu.
                    </p>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <Badge variant={closed.variant}>{closed.label}</Badge>
                  <span className="text-sm text-muted-foreground">Tahap terakhir: {stageLabel(order.preorder_stage)}</span>
                </div>
                <p className="text-2xl font-bold tabular-nums">{formatCurrency(order.total)}</p>
                {order.status === "void" ? (
                  <p className="text-sm text-muted-foreground">Alasan batal: {order.void_reason ?? "-"}</p>
                ) : (
                  <>
                    {order.completed_at && (
                      <p className="text-sm text-muted-foreground">
                        Diselesaikan {new Date(order.completed_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                      </p>
                    )}
                    <Link href={`/receipt/${order.id}`} className={cn(buttonVariants({ variant: "outline" }), "rounded-xl")}>
                      <ReceiptText className="h-4 w-4" /> Lihat struk
                    </Link>
                  </>
                )}
              </div>
            )}
          </section>

          {open && canVoid && (
            <button
              type="button"
              onClick={() => setCancelOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-destructive"
            >
              <XCircle className="h-4 w-4" /> Batalkan pesanan
            </button>
          )}
        </aside>
      </div>

      {open && (
        <>
          <DepositModal
            open={depositOpen}
            order={order}
            channels={channels}
            onClose={() => setDepositOpen(false)}
            onSaved={(saved) => {
              setOrder(saved);
              setDepositOpen(false);
              toast.success("DP dicatat.");
            }}
          />
          <BillPaymentModal
            open={payOpen}
            onClose={() => setPayOpen(false)}
            bill={order as unknown as OpenBillTransaction}
            title={`Pesanan ${order.transaction_number}`}
            channels={channels}
            kasbonEnabled={!!settings?.enable_kasbon}
            commissionableItemIds={commissionableItemIds}
            onPaid={(transactionId, action) => {
              const extra = action === "print" ? "&print=1" : action === "wa" ? "&share=wa" : "";
              router.replace(`/receipt/${transactionId}?paid=1${extra}`);
            }}
          />
          <VoidDialog
            open={cancelOpen}
            transactionId={order.id}
            title="Batalkan pesanan ini?"
            description={
              Number(order.deposit_total) > 0
                ? `DP ${formatCurrency(order.deposit_total)} dicatat dikembalikan ke pelanggan. DP tunai keluar dari laci shift yang sedang buka; DP transfer dikembalikan di luar aplikasi.`
                : "Pesanan dibatalkan. Stok tidak berubah karena belum dipotong."
            }
            confirmLabel="Batalkan Pesanan"
            onClose={() => setCancelOpen(false)}
            onVoided={() => {
              setCancelOpen(false);
              toast.success(`Pesanan ${order.transaction_number} dibatalkan.`);
              load();
            }}
          />
        </>
      )}
    </Page>
  );
}
