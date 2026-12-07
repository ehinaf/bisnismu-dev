"use client";

import { Suspense, use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Ban,
  CircleCheck,
  ChevronLeft,
  FileText,
  MessageCircle,
  NotebookPen,
  Plus,
  Printer,
  ReceiptText,
  Settings2,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Kbd } from "@/components/ui/kbd";
import { Page } from "@/components/ui/page";
import { Skeleton } from "@/components/ui/skeleton";
import { VoidDialog } from "@/components/pos/void-dialog";
import { RefundDialog } from "@/components/pos/refund-dialog";
import { ReceiptPaper, ReceiptPaperSkeleton } from "@/components/receipt/receipt-paper";
import { PrinterDialog } from "@/components/receipt/printer-dialog";
import { Tooltip } from "@/components/ui/tooltip";
import { usePrintReceipt } from "@/lib/printer/use-print-receipt";
import {
  DetailsPanel,
  PanelsSkeleton,
  PaymentsPanel,
  TransactionStatusBadge,
  formatDateTime,
  receivableTotal,
} from "@/components/receipt/transaction-panels";
import { apiClient, ApiError } from "@/lib/api-client";
import { getUser } from "@/lib/auth";
import { formatCurrency } from "@/lib/format";
import { canInvoice, invoiceHrefFor } from "@/lib/invoices";
import { shortOrderNumber } from "@/lib/held-orders";
import { useOpenOrdersCount } from "@/lib/hooks/use-open-orders-count";
import { PERMISSIONS, usePermissions } from "@/lib/hooks/use-permissions";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import { whatsAppLink } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import type { PublicReceipt, TransactionDetail } from "@/lib/types";

// Kolom kanan = struk (lebarnya kira-kira kertas 80 mm di layar), kiri = info & aksi.
const LAYOUT = "grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start print:block";

export default function ReceiptPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<ReceiptLoading />}>
      <ReceiptPageContent {...props} />
    </Suspense>
  );
}

function ReceiptLoading() {
  return (
    <Page width="full">
      <div className="flex flex-col gap-3" aria-hidden>
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-7 w-52" />
      </div>
      <div className={LAYOUT}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6">
            <div className="flex items-center gap-4">
              <Skeleton className="h-14 w-14 rounded-full" />
              <div className="flex flex-col gap-2">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-3.5 w-64" />
              </div>
            </div>
            <Skeleton className="h-24 w-full rounded-xl" />
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-12 w-48 rounded-xl" />
              <Skeleton className="h-12 w-36 rounded-xl" />
              <Skeleton className="h-12 w-36 rounded-xl" />
            </div>
          </div>
          <PanelsSkeleton />
        </div>
        <ReceiptPaperSkeleton />
      </div>
    </Page>
  );
}

function ReceiptPageContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const searchParams = useSearchParams();
  const router = useRouter();
  const settings = useBusinessSettings();
  const { count: heldCount, refresh: refreshHeld } = useOpenOrdersCount();
  const [transaction, setTransaction] = useState<TransactionDetail | null>(null);
  const [receipt, setReceipt] = useState<PublicReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const autoActionDone = useRef(false);
  const newSaleRef = useRef<HTMLButtonElement>(null);
  const permissions = usePermissions();
  const [voidOpen, setVoidOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [printerOpen, setPrinterOpen] = useState(false);
  const { print, mode: printMode, busy: printing } = usePrintReceipt(receipt);

  // ?paid=1 = baru saja dibayar (dari kasir / order ditahan) → layar sukses ala
  // Square: kembalian besar + "Transaksi baru". Tanpa itu = melihat transaksi lama.
  const justPaid = searchParams.get("paid") === "1";
  const fromHold = searchParams.get("from") === "hold";

  function loadTransaction() {
    Promise.all([
      apiClient.get<TransactionDetail>(`/transactions/${id}`),
      apiClient.get<PublicReceipt>(`/transactions/${id}/receipt`),
    ])
      .then(([detail, paper]) => {
        setTransaction(detail);
        setReceipt(paper);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat struk."));
  }

  useEffect(() => {
    loadTransaction();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (justPaid && fromHold) void refreshHeld();
  }, [justPaid, fromHold, refreshHeld]);

  function handleShareWhatsApp() {
    if (!transaction) return;
    // Tautan publik bertoken — pembeli tidak perlu login untuk membuka struknya.
    const publicUrl = `${window.location.origin}/r/${transaction.receipt_token}`;
    const greeting = transaction.customer ? `Halo ${transaction.customer.name}, ` : "";
    const text = `${greeting}berikut struk ${transaction.transaction_number}\nTotal: ${formatCurrency(transaction.total)}\n${publicUrl}`;
    window.open(whatsAppLink(text, transaction.customer?.phone), "_blank");
  }

  // Dipicu dari tombol "Simpan & Cetak" / "Simpan & WA" di panel Bayar.
  useEffect(() => {
    if (!transaction || autoActionDone.current) return;
    autoActionDone.current = true;
    if (searchParams.get("print") === "1") void print({ auto: true });
    else if (searchParams.get("share") === "wa") handleShareWhatsApp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transaction]);

  // Layar sukses: Enter = Transaksi baru (tombolnya juga difokus otomatis).
  useEffect(() => {
    if (!justPaid || !transaction) return;
    // Layar sentuh tidak butuh fokus keyboard (cincin fokus hanya mengganggu).
    if (!window.matchMedia("(pointer: coarse)").matches) newSaleRef.current?.focus({ preventScroll: true });
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Enter" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && t !== document.body) return; // tombol/input yang fokus menangani sendiri
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      router.push("/transactions");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [justPaid, transaction, router]);

  if (error) {
    return (
      <Page width="narrow">
        <EmptyState
          icon={ReceiptText}
          title="Struk tidak bisa dimuat"
          description={error}
          action={
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => router.push("/history")}>
                Ke Riwayat
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setError(null);
                  loadTransaction();
                }}
              >
                Coba lagi
              </Button>
            </div>
          }
        />
      </Page>
    );
  }
  if (!transaction) return <ReceiptLoading />;

  const isRefund = transaction.transaction_type === "refund";
  const isVoid = transaction.status === "void";
  const canRefund =
    !isRefund &&
    (transaction.status === "completed" || transaction.status === "partially_refunded") &&
    !!permissions?.includes(PERMISSIONS.REFUND_TRANSACTION);
  const canVoid =
    !isRefund && transaction.status === "completed" && !!permissions?.includes(PERMISSIONS.VOID_TRANSACTION);
  const showSuccess = justPaid && !isRefund && transaction.status === "completed";
  const short = shortOrderNumber(transaction.transaction_number);
  const heldLabel = settings?.enable_tables ? "Meja & Order" : "Hold Order";
  const customerFirstName = transaction.customer?.name.split(" ")[0];
  const invoiced = transaction.invoice_links?.[0]?.invoice ?? null;
  // Kasir & manajemen; staf tidak membuat faktur.
  const showInvoice = (canInvoice(transaction) || !!invoiced) && getUser()?.role !== "staff";
  const invoiceButton = showInvoice && (
    <Button
      variant="outline"
      className="h-12 w-full min-w-0 rounded-xl px-5 sm:w-auto"
      onClick={() => router.push(invoiceHrefFor(transaction))}
    >
      <FileText className="h-4 w-4 shrink-0" />
      <span className="truncate">{invoiced ? "Lihat faktur" : "Buat faktur"}</span>
    </Button>
  );

  const shareButton = (
    <Button
      variant="outline"
      className="h-12 w-full min-w-0 rounded-xl px-5 sm:w-auto"
      onClick={handleShareWhatsApp}
    >
      <MessageCircle className="h-4 w-4 shrink-0" />
      <span className="truncate">
        {transaction.customer?.phone ? `WhatsApp ke ${customerFirstName}` : "Kirim WhatsApp"}
      </span>
    </Button>
  );
  const printerSettings = (className?: string) => (
    <Tooltip content="Atur printer">
      <Button
        variant="outline"
        size="icon"
        className={className}
        aria-label="Atur printer struk"
        onClick={() => setPrinterOpen(true)}
      >
        <Settings2 className="h-4 w-4" />
      </Button>
    </Tooltip>
  );
  const printLabel = printing ? "Mencetak..." : printMode === "bluetooth" ? "Cetak (Bluetooth)" : "Cetak struk";
  const printButton = (
    <span className="flex gap-2">
      <Button
        variant="outline"
        className="h-12 flex-1 rounded-xl px-5 sm:flex-none"
        disabled={printing}
        onClick={() => void print()}
      >
        <Printer className="h-4 w-4" />
        {printLabel}
      </Button>
      {printerSettings("h-12 w-12 rounded-xl")}
    </span>
  );

  return (
    <Page width="full" className="print:max-w-none print:p-0">
      {/* Judul */}
      <header className="no-print flex flex-col gap-3">
        {!showSuccess && (
          <Link
            href={isRefund && transaction.reference_transaction ? `/receipt/${transaction.reference_transaction.id}` : "/history"}
            className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" />
            {isRefund && transaction.reference_transaction ? "Ke transaksi asal" : "Kembali ke Riwayat"}
          </Link>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">
                {isRefund ? "Refund" : "Transaksi"} {short}
              </h1>
              <TransactionStatusBadge transaction={transaction} />
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {transaction.transaction_number} · {formatDateTime(transaction.completed_at ?? transaction.created_at)}
            </p>
          </div>
          {!showSuccess && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={printing} onClick={() => void print()}>
                <Printer className="h-4 w-4" /> {printing ? "Mencetak..." : "Cetak"}
              </Button>
              {printerSettings()}
              <Button variant="outline" onClick={handleShareWhatsApp}>
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </Button>
              {showInvoice && (
                <Button variant="outline" onClick={() => router.push(invoiceHrefFor(transaction))}>
                  <FileText className="h-4 w-4" /> {invoiced ? invoiced.invoice_number : "Faktur"}
                </Button>
              )}
            </div>
          )}
        </div>
      </header>

      <div className={LAYOUT}>
        {/* Kiri: status, aksi, rincian — tidak ikut tercetak */}
        <div className="no-print flex min-w-0 flex-col gap-4">
          {showSuccess && (
            <SuccessHero
              transaction={transaction}
              newSaleRef={newSaleRef}
              printButton={printButton}
              shareButton={shareButton}
              invoiceButton={invoiceButton}
              heldLink={
                fromHold && heldCount > 0 ? (
                  <Link href="/tables" className="font-medium text-primary hover:underline">
                    {heldCount} order lain masih ditahan — buka {heldLabel}
                  </Link>
                ) : null
              }
            />
          )}

          {/* Status khusus: dibatalkan / refund */}
          {isVoid && (
            <div className="flex items-start gap-3 rounded-2xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm">
              <Ban aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="font-semibold text-destructive">Transaksi ini dibatalkan</p>
                {transaction.void_reason && (
                  <p className="mt-0.5 text-muted-foreground">Alasan: {transaction.void_reason}</p>
                )}
              </div>
            </div>
          )}
          {isRefund && transaction.reference_transaction && (
            <div className="flex items-start gap-3 rounded-2xl border border-info/25 bg-info/10 px-4 py-3 text-sm">
              <Undo2 aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-info" />
              <p>
                Refund untuk{" "}
                <Link
                  href={`/receipt/${transaction.reference_transaction.id}`}
                  className="font-medium text-primary underline underline-offset-2"
                >
                  {transaction.reference_transaction.transaction_number}
                </Link>
                {transaction.notes && <span className="text-muted-foreground"> · Alasan: {transaction.notes}</span>}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <PaymentsPanel transaction={transaction} />
            <DetailsPanel transaction={transaction} />
          </div>

          {transaction.refund_transactions.length > 0 && (
            <section className="rounded-2xl border border-border bg-card">
              <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">
                Riwayat refund ({transaction.refund_transactions.length})
              </h2>
              <ul className="divide-y divide-border">
                {transaction.refund_transactions.map((r) => (
                  <li key={r.id}>
                    <Link
                      href={`/receipt/${r.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted/40"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{r.transaction_number}</span>
                        <span className="text-xs text-muted-foreground">{formatDateTime(r.created_at)}</span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(r.total)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Tindakan koreksi — sengaja dipisah & tidak mencolok */}
          {(canRefund || canVoid) && (
            <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3 text-sm">
                <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <p className="font-medium">Ada yang perlu dikoreksi?</p>
                  <p className="text-muted-foreground">
                    {invoiced
                      ? `Transaksi ini tercantum di faktur ${invoiced.invoice_number} — keluarkan dari faktur atau batalkan fakturnya sebelum refund/batal.`
                      : "Refund untuk barang yang dikembalikan; batalkan bila transaksi salah input."}
                  </p>
                </div>
              </div>
              <div className="flex w-full shrink-0 gap-2 sm:w-auto">
                {canRefund && (
                  <Button variant="outline" className="flex-1 rounded-xl sm:flex-none" onClick={() => setRefundOpen(true)}>
                    <Undo2 className="h-4 w-4" /> Refund
                  </Button>
                )}
                {canVoid && (
                  <Button
                    variant="outline"
                    className="flex-1 rounded-xl border-destructive/30 text-destructive sm:flex-none hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setVoidOpen(true)}
                  >
                    <Ban className="h-4 w-4" /> Batalkan
                  </Button>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Kanan: struk — satu-satunya yang tercetak */}
        <aside className="flex flex-col gap-2 lg:sticky lg:top-4 print:static">
          <div className="no-print flex items-baseline justify-between gap-2 px-1">
            <p className="text-sm font-semibold">Struk pelanggan</p>
            <p className="text-xs text-muted-foreground">Sama dengan cetak & WhatsApp</p>
          </div>
          {receipt ? (
            // Cetak: printer thermal 58/80 mm = selebar kertas; A4/PDF = kolom 80 mm di tengah.
            <ReceiptPaper receipt={receipt} className="shadow-sm print:mx-auto print:max-w-[80mm] print:shadow-none" />
          ) : (
            <ReceiptPaperSkeleton />
          )}
        </aside>
      </div>

      {canRefund && (
        <RefundDialog
          open={refundOpen}
          transactionId={transaction.id}
          transactionNumber={transaction.transaction_number}
          onClose={() => setRefundOpen(false)}
          onRefunded={(refundId) => {
            setRefundOpen(false);
            toast.success("Refund tersimpan.");
            router.push(`/receipt/${refundId}`);
          }}
        />
      )}
      <PrinterDialog open={printerOpen} onClose={() => setPrinterOpen(false)} />
      {canVoid && (
        <VoidDialog
          open={voidOpen}
          transactionId={transaction.id}
          title="Batalkan transaksi?"
          description={`Stok, poin pelanggan, dan kuota voucher dari ${transaction.transaction_number} dikembalikan. Kembalikan pembayaran ${formatCurrency(transaction.total)} ke pembeli lewat metode yang sama.`}
          confirmLabel="Batalkan Transaksi"
          onClose={() => setVoidOpen(false)}
          onVoided={() => {
            setVoidOpen(false);
            toast.success(`Transaksi ${transaction.transaction_number} dibatalkan.`);
            // Keluar dari layar sukses: transaksi ini sudah tidak "berhasil".
            if (justPaid) router.replace(`/receipt/${transaction.id}`);
            loadTransaction();
          }}
        />
      )}
    </Page>
  );
}

// Layar sukses setelah bayar (pola Square): yang paling dibutuhkan kasir saat
// itu — berapa kembalian — dibuat paling besar; lalu satu aksi utama.
function SuccessHero({
  transaction,
  newSaleRef,
  printButton,
  shareButton,
  invoiceButton,
  heldLink,
}: {
  transaction: TransactionDetail;
  newSaleRef: React.RefObject<HTMLButtonElement | null>;
  printButton: React.ReactNode;
  shareButton: React.ReactNode;
  invoiceButton: React.ReactNode;
  heldLink: React.ReactNode;
}) {
  const router = useRouter();
  const change = Number(transaction.change_due);
  const kasbon = receivableTotal(transaction);
  const methods = transaction.payments
    .filter((p) => !p.is_receivable)
    .map((p) => (p.is_deposit ? `DP ${p.channel_name_snapshot}` : p.channel_name_snapshot))
    .join(" + ");

  let label: string;
  let amount: number;
  let detail: string;
  let tone: "success" | "warning" | "primary";
  if (change > 0) {
    label = "Kembalian";
    amount = change;
    detail = `Uang diterima ${formatCurrency(transaction.amount_paid)} · total ${formatCurrency(transaction.total)}`;
    tone = "success";
  } else if (kasbon > 0) {
    label = "Dicatat sebagai kasbon";
    amount = kasbon;
    detail = `Atas nama ${transaction.customer?.name ?? "pelanggan"}${methods ? ` · sisanya dibayar ${methods}` : ""}`;
    tone = "warning";
  } else {
    label = "Total dibayar";
    amount = Number(transaction.total);
    detail = methods ? `Lunas via ${methods} · tanpa kembalian` : "Lunas · tanpa kembalian";
    tone = "primary";
  }

  return (
    <section
      aria-labelledby="pay-success-title"
      className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-5 sm:p-6"
    >
      <div className="flex items-center gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
          <CircleCheck aria-hidden className="h-8 w-8" />
        </span>
        <div className="min-w-0 leading-tight">
          <h2 id="pay-success-title" className="text-xl font-semibold tracking-tight">
            Pembayaran berhasil
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {transaction.customer ? `${transaction.customer.name} · ` : ""}
            {formatCurrency(transaction.total)} · transaksi sudah tersimpan
          </p>
        </div>
      </div>

      <div
        role="status"
        className={cn(
          "flex flex-col gap-1 rounded-xl border px-5 py-4",
          tone === "success" && "border-success/25 bg-success/10",
          tone === "warning" && "border-warning/25 bg-warning/10",
          tone === "primary" && "border-primary/15 bg-primary/5",
        )}
      >
        <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {tone === "warning" && <NotebookPen aria-hidden className="h-3.5 w-3.5" />}
          {label}
        </p>
        <p
          className={cn(
            "text-4xl font-bold tracking-tight tabular-nums sm:text-5xl",
            tone === "success" && "text-success",
            tone === "warning" && "text-warning",
            tone === "primary" && "text-primary",
          )}
        >
          {formatCurrency(amount)}
        </p>
        <p className="text-sm text-muted-foreground">{detail}</p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button
          ref={newSaleRef}
          type="button"
          onClick={() => router.push("/transactions")}
          className="flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-primary-foreground shadow-sm shadow-primary/25 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:flex-1"
        >
          <Plus className="h-5 w-5" />
          Transaksi baru
          <Kbd className="hidden border-primary-foreground/30 bg-primary-foreground/10 text-primary-foreground md:inline-flex">
            Enter
          </Kbd>
        </button>
        {printButton}
        {shareButton}
        {invoiceButton}
      </div>

      {heldLink && <p className="-mt-1 text-sm">{heldLink}</p>}
    </section>
  );
}
