"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Ban, ChevronRight, HandCoins, Pencil, Printer } from "lucide-react";
import { InvoiceDocument } from "@/components/invoices/invoice-document";
import { InvoicePaymentModal } from "@/components/invoices/invoice-payment-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { ReasonDialog } from "@/components/ui/reason-dialog";
import { RowMenu } from "@/components/ui/row-menu";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import type { AuthUser } from "@/lib/auth";
import { formatCurrency } from "@/lib/format";
import { MANAGEMENT_ROLES, useRoleGuard } from "@/lib/hooks/use-management-guard";
import { invoiceBadge, invoiceDate, invoiceMessage } from "@/lib/invoices";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import { whatsAppLink } from "@/lib/whatsapp";
import type { Business, InvoiceDetail } from "@/lib/types";

const ROLES: ReadonlyArray<AuthUser["role"]> = [...MANAGEMENT_ROLES, "cashier"];

export default function InvoicePage() {
  const role = useRoleGuard(ROLES);
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const settings = useBusinessSettings();
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(() => {
    apiClient
      .get<InvoiceDetail>(`/invoices/${id}`)
      .then(setInvoice)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat faktur."));
  }, [id]);

  useEffect(() => {
    load();
    apiClient
      .get<Business>("/tenant/business")
      .then(setBusiness)
      .catch(() => setBusiness(null));
  }, [load]);

  if (!role) return null;
  const canManage = MANAGEMENT_ROLES.includes(role);
  const cancelled = invoice?.status === "cancelled";
  const due = invoice ? Number(invoice.totals.amount_due) : 0;
  const badge = invoice ? invoiceBadge(invoice) : null;

  return (
    <Page width="wide" className="print:max-w-none print:p-0">
      {/* Kertas A4; margin cetak diatur di sini, bukan di dokumen. */}
      <style>{"@media print { @page { size: A4; margin: 12mm; } }"}</style>
      <div className="no-print flex flex-col gap-4">
        <PageHeader
          title={invoice ? invoice.invoice_number : "Faktur"}
          description={invoice ? `${invoice.bill_to_name} · ${invoiceDate(invoice.issue_date)}` : undefined}
          backHref="/invoices"
          backLabel="Faktur"
          action={
            invoice && (
              <>
                <Button onClick={() => window.print()}>
                  <Printer className="h-4 w-4" /> Cetak / simpan PDF
                </Button>
                {!cancelled && due > 0 && (
                  <Button variant="outline" onClick={() => setPaying(true)}>
                    <HandCoins className="h-4 w-4" /> Terima pembayaran
                  </Button>
                )}
                {!cancelled && (
                  <Button variant="outline" onClick={() => router.push(`/invoices/${invoice.id}/edit`)}>
                    <Pencil className="h-4 w-4" /> Ubah
                  </Button>
                )}
                <RowMenu
                  label="Aksi lain"
                  items={[
                    {
                      label: invoice.customer?.phone ? `WhatsApp ke ${invoice.customer.name ?? "pelanggan"}` : "Kirim WhatsApp",
                      onSelect: () =>
                        window.open(
                          whatsAppLink(invoiceMessage(invoice, formatCurrency(invoice.totals.total)), invoice.customer?.phone),
                          "_blank",
                          "noopener",
                        ),
                    },
                    ...(canManage && !cancelled
                      ? [{ label: "Batalkan faktur", destructive: true, onSelect: () => setCancelling(true) }]
                      : []),
                  ]}
                />
              </>
            )
          }
        />

        {invoice && (
          <>
            {cancelled && (
              <div className="flex items-start gap-3 rounded-2xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm">
                <Ban aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                <div>
                  <p className="font-semibold text-destructive">Faktur ini dibatalkan</p>
                  <p className="mt-0.5 text-muted-foreground">
                    {invoice.cancel_reason ? `Alasan: ${invoice.cancel_reason}` : ""}
                    {invoice.canceller ? ` · oleh ${invoice.canceller.name}` : ""}. Transaksinya bisa dimasukkan ke faktur lain.
                  </p>
                </div>
              </div>
            )}

            <section className="grid grid-cols-2 gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-4">
              <Figure label="Status">{badge && <Badge variant={badge.variant}>{badge.label}</Badge>}</Figure>
              <Figure label="Total">{formatCurrency(invoice.totals.total)}</Figure>
              <Figure label="Sudah dibayar">{formatCurrency(invoice.totals.amount_paid)}</Figure>
              <Figure label={invoice.due_date ? `Sisa · tempo ${invoiceDate(invoice.due_date, "short")}` : "Sisa tagihan"}>
                <span className={cn(due > 0 && !cancelled && (invoice.is_overdue ? "text-destructive" : "text-warning"))}>
                  {cancelled ? "—" : formatCurrency(invoice.totals.amount_due)}
                </span>
              </Figure>
            </section>

            <section aria-label="Transaksi di faktur ini" className="rounded-2xl border border-border bg-card">
              <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">
                Transaksi di faktur ini ({invoice.sections.length})
              </h2>
              <ul className="divide-y divide-border">
                {invoice.sections.map((section, index) => (
                  <li key={section.id}>
                    <Link
                      href={`/receipt/${section.transaction.id}`}
                      className="flex items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted/40"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{section.label || `Bagian ${index + 1}`}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {section.transaction.transaction_number} ·{" "}
                          {invoiceDate(section.transaction.completed_at ?? section.transaction.created_at, "short")}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-semibold tabular-nums">{formatCurrency(section.transaction.total)}</span>
                        <span className={cn("block text-xs", Number(section.amount_due) > 0 ? "text-warning" : "text-success")}>
                          {Number(section.amount_due) > 0 ? `Sisa ${formatCurrency(section.amount_due)}` : "Lunas"}
                        </span>
                      </span>
                      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            <p className="flex items-center gap-2 text-sm font-semibold">
              Pratinjau dokumen
              <span className="font-normal text-muted-foreground">— yang tercetak hanya bagian ini</span>
            </p>
          </>
        )}
      </div>

      {error ? (
        <ErrorBanner message={error} />
      ) : !invoice ? (
        <SkeletonRegion label="Memuat faktur">
          <Skeleton className="h-[40rem] rounded-xl" />
        </SkeletonRegion>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-white p-10 shadow-sm print:overflow-visible print:rounded-none print:border-0 print:p-0 print:shadow-none">
          <InvoiceDocument
            invoice={invoice}
            business={business}
            logoUrl={settings?.logo_url}
            footer={settings?.receipt_footer}
            className="mx-auto min-w-[44rem] max-w-[52rem] print:min-w-0 print:max-w-none"
          />
        </div>
      )}

      {paying && invoice && (
        <InvoicePaymentModal
          invoice={invoice}
          onClose={() => setPaying(false)}
          onSaved={(saved) => setInvoice(saved)}
        />
      )}
      {cancelling && invoice && (
        <ReasonDialog
          title="Batalkan faktur?"
          description={`${invoice.invoice_number} tidak berlaku lagi dan tercatat di log aktivitas. Transaksi & pembayarannya tidak berubah, dan bisa dimasukkan ke faktur baru.`}
          label="Alasan pembatalan"
          placeholder="Mis. salah alamat, diganti faktur baru"
          confirmLabel="Batalkan faktur"
          destructive
          onClose={() => setCancelling(false)}
          onConfirm={async (reason) => {
            const saved = await apiClient.post<InvoiceDetail>(`/invoices/${invoice.id}/cancel`, { reason });
            setInvoice(saved);
            setCancelling(false);
            toast.success(`Faktur ${saved.invoice_number} dibatalkan.`);
          }}
        />
      )}
    </Page>
  );
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <div className="mt-1 text-base font-semibold tabular-nums">{children}</div>
    </div>
  );
}
