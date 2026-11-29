"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { MessageCircle, Pencil, UserX } from "lucide-react";
import { CustomerFormModal } from "@/components/customers/customer-form-modal";
import { InstallmentModal } from "@/components/customers/installment-modal";
import { AvatarBlock } from "@/components/ui/avatar-block";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton, SkeletonCard, SkeletonRegion, SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { addMoney, decimal, roundRupiah, subtractMoney } from "@/lib/money";
import { isOpenReceivable, methodLabel, RECEIVABLE_STATUS, remainingOf } from "@/lib/receivables";
import { toWhatsAppNumber, whatsAppLink } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import type { Customer, CustomerReceivable, LoyaltyPointEntry } from "@/lib/types";

const ENTRY_LABEL: Record<LoyaltyPointEntry["entry_type"], string> = {
  earn: "Poin diperoleh",
  redeem: "Poin ditukar",
  expired: "Poin kedaluwarsa",
  adjustment: "Penyesuaian poin",
};

const dateOf = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
const dateTimeOf = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const ready = useManagementGuard();

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [receivables, setReceivables] = useState<CustomerReceivable[]>([]);
  const [loyalty, setLoyalty] = useState<LoyaltyPointEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState<CustomerReceivable | null>(null);
  const [filter, setFilter] = useState<"open" | "all">("open");

  const load = useCallback(async () => {
    setError(null);
    try {
      const [cust, recv, points] = await Promise.all([
        apiClient.get<Customer>(`/customers/${id}`),
        apiClient.get<CustomerReceivable[]>(`/customers/${id}/receivables`),
        apiClient.get<LoyaltyPointEntry[]>(`/customers/${id}/loyalty`),
      ]);
      setCustomer(cust);
      setReceivables(recv);
      setLoyalty(points);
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
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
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
  const reminder = `Halo ${customer.name ?? ""}, kami ingatkan sisa kasbon Anda sebesar ${formatCurrency(outstanding)}. Terima kasih.`;

  return (
    <Page width="full">
      <PageHeader
        title={name}
        description={[customer.phone, customer.email].filter(Boolean).join(" · ") || "Belum ada kontak"}
        backHref="/customers"
        backLabel="Pelanggan"
        action={
          <>
            {phone && (
              <a
                href={outstanding > 0 ? whatsAppLink(reminder, customer.phone) : `https://wa.me/${phone}`}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: "outline" })}
              >
                <MessageCircle className="h-4 w-4" /> {outstanding > 0 ? "Ingatkan kasbon" : "WhatsApp"}
              </a>
            )}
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
        <StatCard label="Kunjungan" value={`${customer.visit_count}×`} />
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

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <section aria-labelledby="receivables" className="flex min-w-0 flex-col gap-3">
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
            <p className="rounded-2xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
              {receivables.length === 0 ? "Pelanggan ini tidak punya catatan kasbon." : "Semua kasbon sudah lunas."}
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {shown.map((r) => {
                const status = RECEIVABLE_STATUS[r.status];
                const paid = decimal(r.amount).greaterThan(0)
                  ? decimal(r.amount_paid).dividedBy(r.amount).times(100).toNumber()
                  : 0;
                const late = isOpenReceivable(r) && !!r.due_date && Date.parse(r.due_date) < Date.now();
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
                          <li key={p.id} className="flex justify-between gap-3 px-4 py-2">
                            <span className="text-muted-foreground">
                              {dateTimeOf(p.paid_at)} · {methodLabel(p.payment_method)}
                            </span>
                            <span className="tabular-nums">{formatCurrency(p.amount)}</span>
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

        <div className="flex min-w-0 flex-col gap-4">
          <section aria-label="Profil pelanggan" className="rounded-2xl border border-border bg-card p-4">
            <div className="flex items-center gap-3">
              <AvatarBlock name={name} seed={customer.id} round className="h-12 w-12 text-sm" />
              <div className="min-w-0">
                <p className="truncate font-semibold">{name}</p>
                <p className="truncate text-sm text-muted-foreground">{customer.phone ?? "Tanpa telepon"}</p>
              </div>
            </div>
            <dl className="mt-4 flex flex-col gap-2 border-t border-border pt-3 text-sm">
              {[
                ["Email", customer.email],
                ["Alamat", customer.address],
                ["Catatan", customer.notes],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4">
                  <dt className="shrink-0 text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 break-words text-right">{value || "—"}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="loyalty" className="rounded-2xl border border-border bg-card">
            <h2 id="loyalty" className="border-b border-border px-4 py-3 text-base font-semibold">
              Riwayat poin
            </h2>
            {loyalty.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                Belum ada perolehan atau penukaran poin.
              </p>
            ) : (
              <ul className="max-h-[28rem] divide-y divide-border overflow-y-auto">
                {loyalty.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium">{ENTRY_LABEL[entry.entry_type]}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {dateTimeOf(entry.created_at)}
                        {entry.transaction && (
                          <>
                            {" · "}
                            <Link
                              href={`/receipt/${entry.transaction.id}`}
                              className="hover:text-primary hover:underline"
                            >
                              {entry.transaction.transaction_number}
                            </Link>
                          </>
                        )}
                        {entry.notes && ` · ${entry.notes}`}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 font-semibold tabular-nums",
                        entry.points < 0 ? "text-destructive" : "text-success",
                      )}
                    >
                      {entry.points > 0 ? "+" : ""}
                      {entry.points.toLocaleString("id-ID")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {editing && (
        <CustomerFormModal customer={customer} onSaved={() => void load()} onClose={() => setEditing(false)} />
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
