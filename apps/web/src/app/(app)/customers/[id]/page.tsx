"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileText, MessageCircle, Pencil, UserX } from "lucide-react";
import { CustomerFormModal } from "@/components/customers/customer-form-modal";
import { InstallmentModal } from "@/components/customers/installment-modal";
import { LoyaltyHistory } from "@/components/customers/loyalty-history";
import { PurchaseHistory } from "@/components/customers/purchase-history";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { ReasonDialog } from "@/components/ui/reason-dialog";
import { Skeleton, SkeletonCard, SkeletonRegion, SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { apiClient, ApiError } from "@/lib/api-client";
import { dateOf, relativeDay } from "@/lib/customers";
import { todayIso } from "@/lib/dates";
import { formatCurrency } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { addMoney, decimal, roundRupiah, subtractMoney } from "@/lib/money";
import {
  isOpenReceivable,
  methodLabel,
  receivableReminder,
  RECEIVABLE_STATUS,
  remainingOf,
} from "@/lib/receivables";
import { toast } from "@/lib/stores/toast-store";
import { toWhatsAppNumber, whatsAppLink } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import type {
  Customer,
  CustomerPurchase,
  CustomerReceivable,
  LoyaltyPointEntry,
  ReceivablePayment,
} from "@/lib/types";

const dateTimeOf = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const ready = useManagementGuard();

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [receivables, setReceivables] = useState<CustomerReceivable[]>([]);
  const [loyalty, setLoyalty] = useState<LoyaltyPointEntry[]>([]);
  const [purchases, setPurchases] = useState<CustomerPurchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState<CustomerReceivable | null>(null);
  const [cancelling, setCancelling] = useState<{ receivableId: string; payment: ReceivablePayment } | null>(null);
  const [filter, setFilter] = useState<"open" | "all">("open");

  const load = useCallback(async () => {
    setError(null);
    try {
      const [cust, recv, points, bought] = await Promise.all([
        apiClient.get<Customer>(`/customers/${id}`),
        apiClient.get<CustomerReceivable[]>(`/customers/${id}/receivables`),
        apiClient.get<LoyaltyPointEntry[]>(`/customers/${id}/loyalty`),
        apiClient.get<CustomerPurchase[]>(`/customers/${id}/transactions`),
      ]);
      setCustomer(cust);
      setReceivables(recv);
      setLoyalty(points);
      setPurchases(bought);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat data pelanggan.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  if (!ready) return null;

  if (loading) {
    return (
      <Page width="full">
        <SkeletonRegion label="Memuat data pelanggan" className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-3.5 w-36" />
            <Skeleton className="h-7 w-52" />
          </div>
          <SkeletonStatCards count={4} className="lg:grid-cols-4" />
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
            <SkeletonCard rows={5} />
            <SkeletonCard rows={4} />
          </div>
        </SkeletonRegion>
      </Page>
    );
  }

  if (!customer) {
    return (
      <Page width="full">
        <PageHeader title="Pelanggan" backHref="/customers" />
        {error && <ErrorBanner message={error} onRetry={() => void load()} />}
        <EmptyState icon={UserX} title="Pelanggan tidak ditemukan" />
      </Page>
    );
  }

  const name = customer.name ?? "(tanpa nama)";
  const open = receivables.filter(isOpenReceivable);
  const outstanding = addMoney(...open.map(remainingOf));
  const limit = Number(customer.credit_limit);
  const available = Math.max(0, subtractMoney(limit, outstanding));
  const shown = filter === "open" ? open : receivables;
  const phone = toWhatsAppNumber(customer.phone);
  // Terbaru dulu; refund & transaksi batal bukan kunjungan.
  const lastSale = purchases.find((p) => p.transaction_type === "sale" && p.status !== "void");
  const lastVisit = lastSale ? (lastSale.completed_at ?? lastSale.created_at) : null;

  return (
    <Page width="full">
      <PageHeader
        title={name}
        description={`Pelanggan sejak ${dateOf(customer.created_at)}`}
        backHref="/customers"
        backLabel="Pelanggan"
        action={
          <>
            {phone && (
              <a
                href={
                  outstanding > 0
                    ? whatsAppLink(receivableReminder(customer.name, outstanding), customer.phone)
                    : `https://wa.me/${phone}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: "outline" })}
              >
                <MessageCircle className="h-4 w-4" /> {outstanding > 0 ? "Ingatkan kasbon" : "WhatsApp"}
              </a>
            )}
            <Link href={`/invoices/new?customer=${customer.id}`} className={buttonVariants({ variant: "outline" })}>
              <FileText className="h-4 w-4" /> Buat faktur
            </Link>
            <Button onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> Ubah
            </Button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Total belanja"
          value={formatCurrency(customer.total_spent)}
          hint={
            customer.visit_count
              ? `Rata-rata ${formatCurrency(roundRupiah(decimal(customer.total_spent).dividedBy(customer.visit_count)))}`
              : "Belum ada belanja"
          }
        />
        <StatCard
          label="Kunjungan"
          value={`${customer.visit_count}×`}
          hint={lastVisit ? `Terakhir: ${relativeDay(lastVisit).toLowerCase()}` : "Belum pernah datang"}
        />
        <StatCard label="Poin loyalti" value={customer.loyalty_points.toLocaleString("id-ID")} />
        <StatCard
          label="Sisa kasbon"
          value={formatCurrency(outstanding)}
          hint={
            limit > 0 ? `Limit ${formatCurrency(limit)} · tersedia ${formatCurrency(available)}` : "Tanpa limit kasbon"
          }
          accent={outstanding > 0 ? "negative" : undefined}
        />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="flex min-w-0 flex-col gap-6">
        <section aria-labelledby="receivables" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="receivables" className="text-base font-semibold">
              Kasbon
            </h2>
            {receivables.length > 0 && (
              <FilterChips
                label="Filter kasbon"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "open", label: "Belum lunas", count: open.length },
                  { value: "all", label: "Semua", count: receivables.length },
                ]}
              />
            )}
          </div>

          {shown.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">
              {receivables.length === 0 ? "Pelanggan ini tidak punya catatan kasbon." : "Semua kasbon sudah lunas."}
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {shown.map((r) => {
                const status = RECEIVABLE_STATUS[r.status];
                const paid = decimal(r.amount).greaterThan(0)
                  ? decimal(r.amount_paid).dividedBy(r.amount).times(100).toNumber()
                  : 0;
                // Jatuh tempo hari ini belum terlambat (bandingkan tanggal, bukan jam).
                const late = isOpenReceivable(r) && !!r.due_date && r.due_date.slice(0, 10) < todayIso();
                return (
                  <li key={r.id} className="rounded-2xl border border-border bg-card">
                    <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <p className="text-xl font-semibold tabular-nums">
                          {formatCurrency(isOpenReceivable(r) ? remainingOf(r) : r.amount)}
                          {isOpenReceivable(r) && (
                            <span className="text-sm font-normal text-muted-foreground">
                              {" "}
                              dari {formatCurrency(r.amount)}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Sejak {dateOf(r.created_at)}
                          {r.due_date && (
                            <span className={cn(late && "font-medium text-destructive")}>
                              {" "}
                              · jatuh tempo {dateOf(r.due_date)}
                            </span>
                          )}
                          {r.transaction_id && (
                            <>
                              {" · "}
                              <Link
                                href={`/receipt/${r.transaction_id}`}
                                className="font-medium text-primary hover:underline"
                              >
                                Lihat struk
                              </Link>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={status.variant}>{status.label}</Badge>
                        {isOpenReceivable(r) && (
                          <Button size="sm" className="rounded-lg" onClick={() => setPaying(r)}>
                            Terima cicilan
                          </Button>
                        )}
                      </div>
                    </div>
                    <div aria-hidden className="mx-4 mb-4 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-success" style={{ width: `${Math.min(100, paid)}%` }} />
                    </div>
                    {r.payments.length > 0 && (
                      <ul className="divide-y divide-border border-t border-border text-sm">
                        {r.payments.map((p) => (
                          <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2">
                            <span className="min-w-0 text-muted-foreground">
                              {dateTimeOf(p.paid_at)} · {methodLabel(p.payment_method)}
                              {p.paid_to_drawer && " · masuk laci"}
                              {p.deleted_at && (
                                <span className="block text-xs">Dibatalkan: {p.cancel_reason}</span>
                              )}
                            </span>
                            <span className="flex shrink-0 items-center gap-3">
                              <span className={cn("tabular-nums", p.deleted_at && "text-muted-foreground line-through")}>
                                {formatCurrency(p.amount)}
                              </span>
                              {!p.deleted_at && r.status !== "written_off" && (
                                <button
                                  type="button"
                                  onClick={() => setCancelling({ receivableId: r.id, payment: p })}
                                  aria-label={`Batalkan cicilan ${formatCurrency(p.amount)}`}
                                  className="text-xs font-medium text-destructive hover:underline"
                                >
                                  Batalkan
                                </button>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <PurchaseHistory purchases={purchases} />
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <section aria-labelledby="profile" className="rounded-2xl border border-border bg-card">
            <h2 id="profile" className="border-b border-border px-4 py-3 text-base font-semibold">
              Info pelanggan
            </h2>
            <dl className="flex flex-col gap-2 px-4 py-3 text-sm">
              {[
                ["Telepon", customer.phone],
                ["Email", customer.email],
                ["Alamat", customer.address],
                ["Tanggal lahir", customer.birthday ? dateOf(customer.birthday) : null],
                ["Catatan", customer.notes],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4">
                  <dt className="shrink-0 text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 whitespace-pre-line break-words text-right">{value || "—"}</dd>
                </div>
              ))}
            </dl>
          </section>

          <LoyaltyHistory entries={loyalty} />
        </div>
      </div>

      {editing && (
        <CustomerFormModal customer={customer} onSaved={() => void load()} onClose={() => setEditing(false)} />
      )}
      {cancelling && (
        <ReasonDialog
          title="Batalkan cicilan?"
          description={`Cicilan ${formatCurrency(cancelling.payment.amount)} tidak lagi dihitung dan sisa kasbon bertambah lagi.${
            cancelling.payment.paid_to_drawer ? " Uangnya dikeluarkan dari laci bila shift-nya masih buka." : ""
          }`}
          label="Alasan pembatalan"
          placeholder="mis. Salah nominal"
          confirmLabel="Batalkan cicilan"
          destructive
          onConfirm={async (reason) => {
            const result = await apiClient.post<{ paid_to_drawer: boolean; returned_from_drawer: boolean }>(
              `/customers/${id}/receivables/${cancelling.receivableId}/payments/${cancelling.payment.id}/cancel`,
              { reason },
            );
            // Shift sudah ditutup: saldonya tidak diubah diam-diam, jadi beri tahu.
            if (result.paid_to_drawer && !result.returned_from_drawer) {
              toast.success("Cicilan dibatalkan. Shift-nya sudah ditutup, jadi kas laci tidak diubah.");
            } else {
              toast.success("Cicilan dibatalkan.");
            }
            await load();
          }}
          onClose={() => setCancelling(null)}
        />
      )}
      {paying && (
        <InstallmentModal
          customerId={id}
          customerName={name}
          receivable={paying}
          onSaved={() => void load()}
          onClose={() => setPaying(null)}
        />
      )}
    </Page>
  );
}
