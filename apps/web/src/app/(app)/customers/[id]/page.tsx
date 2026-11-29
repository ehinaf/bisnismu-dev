"use client";

import { Skeleton, SkeletonCard, SkeletonRegion, SkeletonStatCards } from "@/components/ui/skeleton";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MoneyInput } from "@/components/ui/money-input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { Page } from "@/components/ui/page";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { StatCard } from "@/components/ui/stat-card";
import { apiClient, ApiError } from "@/lib/api-client";
import { getUser } from "@/lib/auth";
import { formatCurrency } from "@/lib/format";
import type { Customer, CustomerReceivable, LoyaltyPointEntry, ReceivableStatus } from "@/lib/types";
import { addMoney, subtractMoney } from "@/lib/money";

const MANAGEMENT_ROLES = ["owner", "admin", "manager"];

const STATUS_VARIANT: Record<ReceivableStatus, BadgeProps["variant"]> = {
  outstanding: "danger",
  partially_paid: "warning",
  paid: "success",
  written_off: "muted",
};

const STATUS_LABEL: Record<ReceivableStatus, string> = {
  outstanding: "Belum Dibayar",
  partially_paid: "Sebagian",
  paid: "Lunas",
  written_off: "Dihapus",
};

function remaining(r: CustomerReceivable): number {
  return subtractMoney(r.amount, r.amount_paid);
}

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [ready, setReady] = useState(false);

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [receivables, setReceivables] = useState<CustomerReceivable[]>([]);
  const [loyaltyEntries, setLoyaltyEntries] = useState<LoyaltyPointEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [payingId, setPayingId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const user = getUser();
    if (!user || !MANAGEMENT_ROLES.includes(user.role)) {
      router.replace("/transactions");
      return;
    }
    setReady(true);
  }, [router]);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [cust, recv, loyalty] = await Promise.all([
        apiClient.get<Customer>(`/customers/${id}`),
        apiClient.get<CustomerReceivable[]>(`/customers/${id}/receivables`),
        apiClient.get<LoyaltyPointEntry[]>(`/customers/${id}/loyalty`),
      ]);
      setCustomer(cust);
      setReceivables(recv);
      setLoyaltyEntries(loyalty);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat data pelanggan.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (ready) loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, id]);

  function startPayment(receivable: CustomerReceivable) {
    setPayingId(receivable.id);
    setPayAmount(String(remaining(receivable)));
    setPayMethod("cash");
    setError(null);
  }

  async function submitPayment(receivableId: string) {
    const amount = Number(payAmount);
    if (!amount || amount <= 0) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiClient.post(`/customers/${id}/receivables/${receivableId}/payments`, {
        amount,
        payment_method: payMethod,
      });
      setPayingId(null);
      setPayAmount("");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal mencatat cicilan.");
    } finally {
      setSubmitting(false);
    }
  }

  const totalOutstanding = receivables
    .filter((r) => r.status === "outstanding" || r.status === "partially_paid")
    .map(remaining)
    .reduce((sum, value) => addMoney(sum, value), 0);

  if (!ready) return null;
  if (loading) {
    return (
      <Page width="narrow">
        <SkeletonRegion label="Memuat data pelanggan" className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-3.5 w-36" />
            <Skeleton className="h-7 w-52" />
            <Skeleton className="h-4 w-32" />
          </div>
          <SkeletonStatCards />
          <SkeletonCard rows={3} />
          <SkeletonCard rows={3} />
        </SkeletonRegion>
      </Page>
    );
  }
  if (!customer) return <p className="p-4 text-sm text-destructive">Pelanggan tidak ditemukan.</p>;

  return (
    <Page width="narrow">
      <PageHeader
        title={customer.name ?? "(tanpa nama)"}
        description={customer.phone ?? undefined}
        backHref="/customers"
        backLabel="Kembali ke Pelanggan"
      />

      {error && <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Total Belanja" value={formatCurrency(customer.total_spent)} />
        <StatCard label="Poin Loyalti" value={String(customer.loyalty_points)} />
        <StatCard label="Limit Kasbon" value={formatCurrency(customer.credit_limit)} />
        <StatCard
          label="Sisa Piutang"
          value={formatCurrency(totalOutstanding)}
          accent={totalOutstanding > 0 ? "negative" : undefined}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Riwayat Poin Loyalti</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {loyaltyEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada perolehan atau penukaran poin.</p>
          ) : (
            loyaltyEntries.map((entry) => (
              <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2 last:border-0">
                <div>
                  <p className="text-sm font-medium">{entry.entry_type === "earn" ? "Poin diperoleh" : entry.entry_type === "redeem" ? "Poin ditukar" : entry.entry_type === "expired" ? "Poin kedaluwarsa" : "Penyesuaian poin"}</p>
                  <p className="text-xs text-muted-foreground">{new Date(entry.created_at).toLocaleString("id-ID")}{entry.transaction ? ` · ${entry.transaction.transaction_number}` : ""}{entry.notes ? ` · ${entry.notes}` : ""}</p>
                </div>
                <span className={`text-sm font-semibold tabular-nums ${entry.points < 0 ? "text-destructive" : "text-success"}`}>{entry.points > 0 ? "+" : ""}{entry.points.toLocaleString("id-ID")}</span>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Kasbon / Piutang</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {receivables.length === 0 ? (
            <p className="text-sm text-muted-foreground">Pelanggan ini tidak punya catatan kasbon.</p>
          ) : (
            receivables.map((r) => (
              <div key={r.id} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col">
                    <span className="text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleDateString("id-ID")}
                    </span>
                    <span className="text-sm">
                      {formatCurrency(r.amount_paid)} / {formatCurrency(r.amount)} terbayar
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={STATUS_VARIANT[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                    {(r.status === "outstanding" || r.status === "partially_paid") && payingId !== r.id && (
                      <Button size="sm" onClick={() => startPayment(r)}>
                        Bayar Cicilan
                      </Button>
                    )}
                  </div>
                </div>

                {(r.status === "outstanding" || r.status === "partially_paid") && (
                  <p className="mt-1 text-sm font-semibold text-destructive">Sisa: {formatCurrency(remaining(r))}</p>
                )}

                {payingId === r.id && (
                  <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3">
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={`pay-${r.id}`} className="text-xs">
                        Jumlah Cicilan
                      </Label>
                      <MoneyInput
                        id={`pay-${r.id}`}
                        value={Number(payAmount) || 0}
                        onValueChange={(v) => setPayAmount(v ? String(v) : "")}
                        placeholder={remaining(r).toLocaleString("id-ID")}
                        className="h-9 w-36"
                      />
                    </div>
                    <Button size="sm" disabled={submitting} onClick={() => submitPayment(r.id)}>
                      {submitting ? "Menyimpan..." : "Simpan Cicilan"}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setPayingId(null)}>
                      Batal
                    </Button>
                  </div>
                )}

                {r.payments.length > 0 && (
                  <div className="mt-3 flex flex-col gap-1 border-t border-border pt-2">
                    <span className="text-xs text-muted-foreground">Riwayat cicilan:</span>
                    {r.payments.map((p) => (
                      <div key={p.id} className="flex justify-between text-xs">
                        <span>{new Date(p.paid_at).toLocaleDateString("id-ID")} · {p.payment_method}</span>
                        <span>{formatCurrency(p.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </Page>
  );
}
