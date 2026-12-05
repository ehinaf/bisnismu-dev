"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronRight, ClipboardList, SearchX, Store, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { DateRangeFilter, DATE_PRESETS, type DateRange } from "@/components/ui/date-range";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { SearchInput } from "@/components/ui/search-input";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { apiClient, ApiError } from "@/lib/api-client";
import { daysAgoIso, localIsoDate, todayIso } from "@/lib/dates";
import { formatCurrency } from "@/lib/format";
import { addMoney } from "@/lib/money";
import {
  closedLabel,
  depositPercent,
  groupByDay,
  isOverdue,
  itemsSummary,
  PAYMENT_BADGE,
  paymentState,
  preorderMatches,
  STAGE_BADGE,
  stageLabel,
  timeLabel,
} from "@/lib/preorders";
import { cn } from "@/lib/utils";
import type { PreorderListStatus, PreorderSummary } from "@/lib/types";

const REFRESH_MS = 60_000;

type ActiveFilter = "all" | "today" | "tomorrow" | "week" | "late" | "no_deposit";

const STATUS_OPTIONS: ReadonlyArray<{ value: PreorderListStatus; label: string }> = [
  { value: "active", label: "Aktif" },
  { value: "completed", label: "Selesai" },
  { value: "cancelled", label: "Dibatalkan" },
];

function matchesActive(order: PreorderSummary, filter: ActiveFilter, now: number): boolean {
  const day = localIsoDate(new Date(order.scheduled_at));
  if (filter === "today") return day === todayIso();
  if (filter === "tomorrow") return day === daysAgoIso(-1);
  if (filter === "week") return day >= todayIso() && day <= daysAgoIso(-6);
  if (filter === "late") return isOverdue(order, now);
  if (filter === "no_deposit") return paymentState(order) === "none";
  return true;
}

export function PreorderBoard({ outlet }: { outlet: { id: string; name: string } }) {
  const [status, setStatus] = useState<PreorderListStatus>("active");
  const [filter, setFilter] = useState<ActiveFilter>("all");
  const [range, setRange] = useState<DateRange>(DATE_PRESETS.month.range());
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<PreorderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const now = Date.now();

  const load = useCallback(
    async (silent = false) => {
      const request = ++latest.current;
      const params = new URLSearchParams({ outlet_id: outlet.id, status });
      // Riwayat (selesai/batal) dibatasi rentang tanggal antar; yang aktif selalu semua.
      if (status !== "active") {
        params.set("from", range.from);
        params.set("to", range.to);
      }
      if (!silent) setLoading(true);
      try {
        const data = await apiClient.get<PreorderSummary[]>(`/preorders?${params.toString()}`);
        if (request !== latest.current) return;
        setRows(data);
        setError(null);
      } catch (err) {
        if (request !== latest.current || silent) return;
        setRows([]);
        setError(err instanceof ApiError ? err.message : "Gagal memuat pesanan.");
      } finally {
        if (request === latest.current) setLoading(false);
      }
    },
    [outlet.id, status, range.from, range.to],
  );

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(true), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const active = status === "active";
  const searched = useMemo(() => rows.filter((o) => preorderMatches(o, query)), [rows, query]);
  const visible = active ? searched.filter((o) => matchesActive(o, filter, now)) : searched;
  const groups = groupByDay(visible);

  const counts = useMemo(() => {
    const count = (f: ActiveFilter) => searched.filter((o) => matchesActive(o, f, now)).length;
    return { all: searched.length, today: count("today"), tomorrow: count("tomorrow"), week: count("week"), late: count("late"), no_deposit: count("no_deposit") };
    // now berubah tiap render; cukup dihitung ulang saat data berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searched]);

  const totals = useMemo(
    () => ({
      value: addMoney(0, ...rows.map((o) => o.total)),
      deposits: addMoney(0, ...rows.map((o) => o.deposit_total)),
      due: addMoney(0, ...rows.map((o) => o.amount_due)),
      soon: rows.filter((o) => matchesActive(o, "today", now) || matchesActive(o, "tomorrow", now)).length,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows],
  );

  const filterOptions: ReadonlyArray<{ value: ActiveFilter; label: string; count: number }> = [
    { value: "all", label: "Semua aktif", count: counts.all },
    { value: "today", label: "Hari ini", count: counts.today },
    { value: "tomorrow", label: "Besok", count: counts.tomorrow },
    { value: "week", label: "7 hari ke depan", count: counts.week },
    { value: "late", label: "Lewat jadwal", count: counts.late },
    { value: "no_deposit", label: "Belum DP", count: counts.no_deposit },
  ];

  return (
    <div className="flex flex-col gap-4">
      {active && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Pesanan aktif" value={String(rows.length)} hint={counts.late ? `${counts.late} lewat jadwal` : undefined} />
          <StatCard
            label="Hari ini & besok"
            value={String(totals.soon)}
            onClick={() => setFilter(filter === "today" ? "all" : "today")}
            active={filter === "today"}
            hint="Ketuk untuk lihat yang hari ini"
          />
          <StatCard label="Nilai pesanan aktif" value={formatCurrency(totals.value)} hint={`DP terkumpul ${formatCurrency(totals.deposits)}`} />
          <StatCard label="Sisa tagihan" value={formatCurrency(totals.due)} hint="Dibayar saat pesanan diselesaikan" />
        </div>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <SearchInput
            value={query}
            onChange={setQuery}
            label="Cari pesanan"
            placeholder="Cari pelanggan, nomor, menu, alamat…"
            className="md:max-w-sm md:flex-1"
            shortcut
          />
          <FilterChips label="Status pesanan" options={STATUS_OPTIONS} value={status} onChange={setStatus} />
        </div>
        {active ? (
          <FilterChips label="Saring pesanan aktif" options={filterOptions} value={filter} onChange={setFilter} />
        ) : (
          <DateRangeFilter
            value={range}
            onChange={setRange}
            presets={[DATE_PRESETS.week, DATE_PRESETS.month, DATE_PRESETS.thisMonth, DATE_PRESETS.lastMonth]}
            idPrefix="preorder-range"
          />
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRegion label="Memuat pesanan">
          <div className="flex flex-col gap-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
          </div>
        </SkeletonRegion>
      ) : visible.length === 0 ? (
        rows.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title={active ? "Belum ada pesanan aktif" : status === "completed" ? "Belum ada pesanan selesai" : "Tidak ada pesanan batal"}
            description={
              active
                ? "Catat pesanan catering atau kue yang diantar/diambil nanti, lengkap dengan DP-nya."
                : "Coba pilih rentang tanggal lain."
            }
          />
        ) : (
          <EmptyState icon={SearchX} title="Tidak ada yang cocok" description="Ubah kata kunci atau saringan." />
        )
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <section key={group.day} aria-label={group.label} className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3 px-1">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <CalendarDays aria-hidden className="h-4 w-4 text-muted-foreground" />
                  {group.label}
                  {!/^(Hari ini|Besok|Kemarin)$/.test(group.label) ? null : (
                    <span className="font-normal text-muted-foreground">
                      {new Date(group.rows[0].scheduled_at).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}
                    </span>
                  )}
                </h2>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {group.rows.length} pesanan · {formatCurrency(addMoney(0, ...group.rows.map((o) => o.total)))}
                </span>
              </div>
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                {group.rows.map((order) => (
                  <li key={order.id}>
                    <PreorderRow order={order} now={now} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function PreorderRow({ order, now }: { order: PreorderSummary; now: number }) {
  const open = order.status === "open";
  const late = isOverdue(order, now);
  const pay = PAYMENT_BADGE[paymentState(order)];
  const closed = closedLabel(order.status);
  const TypeIcon = order.order_type === "delivery" ? Truck : Store;
  return (
    <Link
      href={`/preorders/${order.id}`}
      className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none sm:items-center"
    >
      <div className="flex w-14 shrink-0 flex-col items-start leading-tight">
        <span className={cn("text-base font-semibold tabular-nums", late && "text-destructive")}>{timeLabel(order.scheduled_at)}</span>
        <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          <TypeIcon aria-hidden className="h-3 w-3" />
          {order.order_type === "delivery" ? "Antar" : "Ambil"}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate font-medium">{order.customer?.name ?? "Tanpa pelanggan"}</span>
          <span className="text-xs text-muted-foreground">{order.transaction_number}</span>
        </p>
        <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{itemsSummary(order.items)}</p>
        {order.delivery_address && <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{order.delivery_address}</p>}
        <div className="mt-1.5 flex flex-wrap gap-1.5 sm:hidden">
          {open ? (
            <>
              {late && <Badge variant="danger">Lewat jadwal</Badge>}
              <Badge variant={STAGE_BADGE[order.preorder_stage ?? "pending"]}>{stageLabel(order.preorder_stage)}</Badge>
              <Badge variant={pay.variant}>{pay.label}</Badge>
            </>
          ) : (
            <Badge variant={closed.variant}>{closed.label}</Badge>
          )}
        </div>
      </div>
      <div className="hidden shrink-0 flex-wrap justify-end gap-1.5 sm:flex sm:w-56">
        {open ? (
          <>
            {late && <Badge variant="danger">Lewat jadwal</Badge>}
            <Badge variant={STAGE_BADGE[order.preorder_stage ?? "pending"]}>{stageLabel(order.preorder_stage)}</Badge>
            <Badge variant={pay.variant}>
              {pay.label}
              {paymentState(order) === "partial" ? ` ${depositPercent(order)}%` : ""}
            </Badge>
          </>
        ) : (
          <Badge variant={closed.variant}>{closed.label}</Badge>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end leading-tight sm:w-32">
        <span className="font-semibold tabular-nums">{formatCurrency(order.total)}</span>
        {open && Number(order.amount_due) > 0 && Number(order.deposit_total) > 0 && (
          <span className="mt-0.5 text-xs tabular-nums text-muted-foreground">sisa {formatCurrency(order.amount_due)}</span>
        )}
      </div>
      <ChevronRight aria-hidden className="mt-1 h-4 w-4 shrink-0 text-muted-foreground sm:mt-0" />
    </Link>
  );
}
