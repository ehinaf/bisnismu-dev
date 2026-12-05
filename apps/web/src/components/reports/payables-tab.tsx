"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Panel, PanelLink, ShareRow, Empty } from "@/components/reports/report-panels";
import type { DateRange } from "@/components/ui/date-range";
import { ErrorBanner } from "@/components/ui/error-banner";
import { SkeletonCard, SkeletonRegion, SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { share } from "@/lib/reports";
import { PAYMENT_METHODS, shortDate } from "@/lib/purchases";
import { cn } from "@/lib/utils";
import type { PayablesBucket, PurchasePayables, PurchasePaymentMethod } from "@/lib/types";

const BUCKETS: Array<{ key: PayablesBucket; label: string; tone?: "warn" | "danger" }> = [
  { key: "not_due", label: "Belum jatuh tempo" },
  { key: "no_due", label: "Tanpa jatuh tempo" },
  { key: "overdue_1_30", label: "Lewat 1–30 hari", tone: "warn" },
  { key: "overdue_31_60", label: "Lewat 31–60 hari", tone: "danger" },
  { key: "overdue_60", label: "Lewat > 60 hari", tone: "danger" },
];

const methodLabel = (method: string) =>
  method === "drawer" ? "Tunai dari laci" : (PAYMENT_METHODS[method as PurchasePaymentMethod] ?? method);

/** Tab Laporan › Utang Supplier: umur utang per hari ini + pembayaran pada rentang terpilih. */
export function PayablesTab({ outletId, range }: { outletId: string; range: DateRange }) {
  const [data, setData] = useState<PurchasePayables | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const request = ++latest.current;
    setError(null);
    apiClient
      .get<PurchasePayables>(`/procurement/payables?outlet_id=${outletId}&from=${range.from}&to=${range.to}`)
      .then((result) => request === latest.current && setData(result))
      .catch((err) => request === latest.current && setError(err instanceof ApiError ? err.message : "Gagal memuat utang supplier."));
  }, [outletId, range.from, range.to]);

  if (error) return <ErrorBanner message={error} />;
  if (!data) {
    return (
      <SkeletonRegion label="Memuat utang supplier" className="flex flex-col gap-6">
        <SkeletonStatCards count={4} className="lg:grid-cols-4" />
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <SkeletonCard rows={5} />
          <SkeletonCard rows={5} />
        </div>
      </SkeletonRegion>
    );
  }

  const total = Number(data.total);
  const overdueCount = data.orders.filter((o) => o.days_overdue > 0).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total utang"
          value={formatCurrency(data.total)}
          hint={data.orders.length ? `${data.orders.length} PO belum lunas · per ${shortDate(data.as_of)}` : "Semua PO lunas"}
        />
        <StatCard
          label="Lewat jatuh tempo"
          value={formatCurrency(data.overdue)}
          hint={overdueCount ? `${overdueCount} PO perlu segera dibayar` : "Tidak ada yang terlambat"}
          accent={overdueCount ? "negative" : undefined}
        />
        <StatCard
          label="Dibayar ke supplier"
          value={formatCurrency(data.period.paid)}
          hint={
            Number(data.period.refunded) > 0
              ? `Uang kembali ${formatCurrency(data.period.refunded)} · pada rentang ini`
              : `${data.period.payment_count} pembayaran pada rentang ini`
          }
        />
        <StatCard label="Pembelian dipesan" value={formatCurrency(data.period.purchased)} hint="Nilai PO yang dipesan pada rentang ini" />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <Panel title="Umur utang" hint={`Sisa tagihan per ${shortDate(data.as_of)}, menurut jatuh tempo`}>
          {total <= 0 ? (
            <Empty>Tidak ada utang ke supplier di outlet ini.</Empty>
          ) : (
            <ul className="flex flex-col gap-4">
              {BUCKETS.map((b) => {
                const value = Number(data.buckets[b.key]);
                return (
                  <li key={b.key} className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span
                        className={cn(
                          "font-medium",
                          value > 0 && b.tone === "warn" && "text-warning",
                          value > 0 && b.tone === "danger" && "text-destructive",
                        )}
                      >
                        {b.label}
                      </span>
                      <span className="font-semibold tabular-nums">{formatCurrency(value)}</span>
                    </div>
                    <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-muted">
                      <span
                        className={cn(
                          "block h-full rounded-full",
                          b.tone === "danger" ? "bg-destructive" : b.tone === "warn" ? "bg-warning" : "bg-primary",
                        )}
                        style={{ width: `${share(value, total)}%` }}
                      />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Per supplier" hint="Diurutkan dari utang terbesar" action={<PanelLink href="/purchases?tab=suppliers">Lihat supplier</PanelLink>}>
          {data.suppliers.length === 0 ? (
            <Empty>Tidak ada utang ke supplier di outlet ini.</Empty>
          ) : (
            <ul className="flex flex-col gap-4">
              {data.suppliers.map((s) => (
                <ShareRow
                  key={s.supplier_id ?? "none"}
                  label={s.name}
                  value={formatCurrency(s.debt)}
                  percent={share(Number(s.debt), total)}
                  detail={`${s.count} PO belum lunas${Number(s.overdue) > 0 ? ` · ${formatCurrency(s.overdue)} lewat jatuh tempo` : ""}`}
                />
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel
        title="PO belum lunas"
        hint="Yang paling lama lewat jatuh tempo di atas"
        action={<PanelLink href="/purchases">Buka Pembelian</PanelLink>}
      >
        {data.orders.length === 0 ? (
          <Empty>Semua PO di outlet ini sudah lunas.</Empty>
        ) : (
          <ul className="-mx-4 divide-y divide-border border-t border-border sm:-mx-5">
            {data.orders.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/purchases/${o.id}`}
                  className="flex items-start justify-between gap-3 px-4 py-3 text-sm hover:bg-muted/40 sm:px-5"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{o.supplier?.name ?? "Tanpa supplier"}</span>
                    <span className="block text-xs text-muted-foreground">
                      {o.po_number} · dipesan {shortDate(o.ordered_at)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end">
                    <span className="font-semibold tabular-nums">{formatCurrency(o.outstanding)}</span>
                    <span
                      className={cn(
                        "text-xs",
                        o.days_overdue > 30 ? "text-destructive" : o.days_overdue > 0 ? "text-warning" : "text-muted-foreground",
                      )}
                    >
                      {o.days_overdue > 0
                        ? `Lewat ${o.days_overdue} hari`
                        : o.due_date
                          ? `Jatuh tempo ${shortDate(o.due_date)}`
                          : "Tanpa jatuh tempo"}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {data.period.by_method.length > 0 && (
        <Panel title="Pembayaran per metode" hint="Pada rentang tanggal terpilih">
          <ul className="flex flex-col gap-4">
            {data.period.by_method.map((m) => (
              <ShareRow
                key={m.method}
                label={methodLabel(m.method)}
                value={formatCurrency(m.total)}
                percent={share(Number(m.total), Number(data.period.paid))}
                detail={`${m.count} pembayaran`}
              />
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
