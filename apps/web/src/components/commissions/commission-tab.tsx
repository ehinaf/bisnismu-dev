"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Percent, Wallet } from "lucide-react";
import { CommissionPayModal } from "@/components/commissions/commission-pay-modal";
import { CommissionSlipModal } from "@/components/commissions/commission-slip";
import { CommissionEntries, CommissionPayments } from "@/components/commissions/commission-tables";
import { AvatarBlock } from "@/components/ui/avatar-block";
import { Button } from "@/components/ui/button";
import { ResultCount } from "@/components/ui/data-table";
import { DATE_PRESETS, DateRangeFilter, rangeLabel, type DatePreset, type DateRange } from "@/components/ui/date-range";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Select } from "@/components/ui/select";
import { Skeleton, SkeletonRegion, SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { Tabs } from "@/components/ui/tabs";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { addMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { CommissionEntry, CommissionPaymentRecord, CommissionSummaryRow } from "@/lib/types";

const ALL_TIME: DateRange = { from: "", to: "" };
const PRESETS: DatePreset[] = [
  { label: "Semua", range: () => ALL_TIME },
  DATE_PRESETS.today,
  DATE_PRESETS.week,
  DATE_PRESETS.thisMonth,
  DATE_PRESETS.lastMonth,
];
/** Batas baris dari GET /commissions. */
const ENTRY_LIMIT = 500;
/** Batas baris dari GET /commissions/payments. */
const PAYMENT_LIMIT = 100;

type Status = "unpaid" | "paid" | "deduction" | "all";
const STATUSES: Array<{ value: Status; label: string }> = [
  { value: "unpaid", label: "Belum dibayar" },
  { value: "paid", label: "Sudah dibayar" },
  { value: "deduction", label: "Potongan" },
  { value: "all", label: "Semua" },
];

function periodName({ from, to }: DateRange) {
  if (from && to) return rangeLabel({ from, to });
  if (from) return `sejak ${rangeLabel({ from, to: from })}`;
  if (to) return `sampai ${rangeLabel({ from: to, to })}`;
  return "";
}

export function CommissionTab({ outlet }: { outlet: { id: string; name: string } | null }) {
  const [range, setRange] = useState<DateRange>(ALL_TIME);
  const [staffId, setStaffId] = useState("");
  const [status, setStatus] = useState<Status>("unpaid");
  const [view, setView] = useState("entries");
  const [summaries, setSummaries] = useState<CommissionSummaryRow[]>([]);
  const [entries, setEntries] = useState<CommissionEntry[]>([]);
  const [payments, setPayments] = useState<CommissionPaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState<CommissionSummaryRow | null>(null);
  const [slip, setSlip] = useState<CommissionPaymentRecord | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const period = new URLSearchParams();
    if (range.from) period.set("from", new Date(`${range.from}T00:00:00`).toISOString());
    if (range.to) period.set("to", new Date(`${range.to}T23:59:59.999`).toISOString());
    const scoped = new URLSearchParams(period);
    if (staffId) scoped.set("staff_id", staffId);
    const listParams = new URLSearchParams(scoped);
    if (status !== "all") listParams.set("status", status);
    try {
      const [summary, rows, history] = await Promise.all([
        apiClient.get<CommissionSummaryRow[]>(`/commissions/summary?${period.toString()}`),
        apiClient.get<CommissionEntry[]>(`/commissions?${listParams.toString()}`),
        apiClient.get<CommissionPaymentRecord[]>(`/commissions/payments?${scoped.toString()}`),
      ]);
      if (request !== latest.current) return;
      setSummaries(summary);
      setEntries(rows);
      setPayments(history);
      setError(null);
    } catch (err) {
      if (request !== latest.current) return;
      setEntries([]);
      setPayments([]);
      setError(err instanceof ApiError ? err.message : "Gagal memuat komisi.");
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [range, staffId, status]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <SkeletonRegion label="Memuat komisi" className="flex flex-col gap-6">
        <SkeletonStatCards count={3} className="lg:grid-cols-3" />
        <Skeleton className="h-64 rounded-2xl" />
      </SkeletonRegion>
    );
  }

  if (summaries.length === 0) {
    return error ? (
      <ErrorBanner message={error} onRetry={() => void load()} />
    ) : (
      <EmptyState
        icon={Percent}
        title="Belum ada komisi"
        description="Atur komisi di produk berjenis Jasa, lalu pilih staf pengerja saat transaksi di kasir."
      />
    );
  }

  const scope = staffId ? summaries.filter((r) => r.user_id === staffId) : summaries;
  const owed = scope.filter((r) => Number(r.payable) > 0);
  const allTime = !range.from && !range.to;
  const suffix = allTime ? "" : ` · ${periodName(range)}`;

  return (
    <div className="flex flex-col gap-5">
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      <div className="flex flex-wrap items-center gap-2">
        <DateRangeFilter value={range} onChange={setRange} presets={PRESETS} idPrefix="commission" />
        <div className="w-full sm:w-56">
          <Select aria-label="Staf" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            <option value="">Semua staf</option>
            {summaries.map((row) => (
              <option key={row.user_id} value={row.user_id}>
                {row.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          label="Terutang sekarang"
          value={formatCurrency(addMoney(0, ...owed.map((r) => r.payable)))}
          hint={
            owed.length === 0
              ? "Semua sudah dibayar"
              : staffId
                ? "Belum dibayar, seluruh tanggal"
                : `Untuk ${owed.length} staf, seluruh tanggal`
          }
        />
        <StatCard
          label={allTime ? "Total komisi bersih" : "Komisi periode ini"}
          value={formatCurrency(addMoney(0, ...scope.map((r) => r.period_amount)))}
          hint={allTime ? "Sudah termasuk potongan" : periodName(range)}
        />
        <StatCard
          label={allTime ? "Sudah dibayar" : "Dibayar periode ini"}
          value={formatCurrency(addMoney(0, ...scope.map((r) => r.period_paid)))}
          hint={allTime ? "Sejak awal" : periodName(range)}
        />
      </div>

      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-3">
        {summaries.map((row) => {
          const payable = Number(row.payable);
          const selected = row.user_id === staffId;
          return (
            <li
              key={row.user_id}
              className={cn(
                "flex flex-col gap-3 rounded-2xl border bg-card p-4",
                selected ? "border-primary ring-1 ring-primary" : "border-border",
              )}
            >
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => setStaffId(selected ? "" : row.user_id)}
                className="-m-1 flex items-center gap-3 rounded-xl p-1 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <AvatarBlock name={row.name} seed={row.user_id} round />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{row.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {allTime ? "Komisi" : "Periode ini"} {formatCurrency(row.period_amount)}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-medium text-primary">
                  {selected ? "Semua staf" : "Rincian"}
                </span>
              </button>
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{payable < 0 ? "Potongan" : "Terutang"}</p>
                  <p className={cn("truncate text-xl font-semibold tabular-nums", payable < 0 && "text-destructive")}>
                    {formatCurrency(Math.abs(payable))}
                  </p>
                </div>
                {payable > 0 && (
                  <Button size="sm" className="shrink-0 rounded-lg" disabled={!outlet} onClick={() => setPaying(row)}>
                    <Wallet className="h-4 w-4" /> Bayar
                  </Button>
                )}
              </div>
              {payable < 0 && (
                <p className="text-xs text-muted-foreground">Dipotong otomatis dari komisi berikutnya.</p>
              )}
            </li>
          );
        })}
      </ul>

      <Tabs
        items={[
          { value: "entries", label: "Rincian pekerjaan" },
          { value: "payments", label: "Riwayat pembayaran", count: payments.length },
        ]}
        value={view}
        onChange={setView}
      />

      {view === "entries" ? (
        <>
          <FilterChips label="Status komisi" value={status} onChange={setStatus} options={STATUSES} />
          {entries.length === 0 ? (
            <EmptyState
              icon={Percent}
              title={status === "unpaid" ? "Tidak ada komisi yang belum dibayar" : "Tidak ada catatan yang cocok"}
              description={allTime && !staffId ? undefined : "Coba ubah periode atau staf."}
            />
          ) : (
            <CommissionEntries
              entries={entries}
              footer={
                entries.length >= ENTRY_LIMIT ? (
                  <span>
                    {ENTRY_LIMIT} catatan terbaru{suffix} — persempit periode untuk melihat sisanya.
                  </span>
                ) : (
                  <>
                    <ResultCount shown={entries.length} total={entries.length} noun="catatan" />
                    <span>
                      Jumlah{" "}
                      <span className="font-semibold tabular-nums text-foreground">
                        {formatCurrency(addMoney(0, ...entries.map((e) => e.amount)))}
                      </span>
                    </span>
                  </>
                )
              }
            />
          )}
        </>
      ) : payments.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="Belum ada pembayaran"
          description={allTime && !staffId ? "Pembayaran komisi akan muncul di sini." : "Coba ubah periode atau staf."}
        />
      ) : (
        <CommissionPayments
          payments={payments}
          onOpen={setSlip}
          footer={
            payments.length >= PAYMENT_LIMIT ? (
              <span>{PAYMENT_LIMIT} pembayaran terbaru — persempit periode untuk melihat sisanya.</span>
            ) : (
              <ResultCount shown={payments.length} total={payments.length} noun="pembayaran" />
            )
          }
        />
      )}

      {paying && outlet && (
        <CommissionPayModal staff={paying} outlet={outlet} onPaid={() => void load()} onClose={() => setPaying(null)} />
      )}
      {slip && (
        <CommissionSlipModal
          record={slip}
          onClose={() => setSlip(null)}
          onCancelled={() => {
            setSlip(null);
            void load();
          }}
        />
      )}
    </div>
  );
}
