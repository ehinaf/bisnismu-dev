"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  History,
  NotebookPen,
  RefreshCw,
  Search,
  SearchX,
  ShoppingCart,
  X,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Kbd } from "@/components/ui/kbd";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Skeleton, SkeletonRegion, SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { ScrollFade } from "@/components/ui/scroll-fade";
import { Tooltip } from "@/components/ui/tooltip";
import { apiClient, ApiError } from "@/lib/api-client";
import { localIsoDate, todayIso } from "@/lib/dates";
import { formatCurrency } from "@/lib/format";
import { TRANSACTION_STATUS_LABEL, TRANSACTION_STATUS_VARIANT } from "@/lib/transaction-status";
import { shortOrderNumber } from "@/lib/held-orders";
import { addMoney } from "@/lib/money";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { cn } from "@/lib/utils";
import type { TransactionHistoryRow, TransactionStatus } from "@/lib/types";

// Sama dengan laporan: penjualan yang (sebagian) di-refund tetap dihitung,
// transaksi refund (total negatif) mengurangi → total bersih hari itu.
const COUNTED_STATUSES: TransactionStatus[] = ["completed", "refunded", "partially_refunded"];

type StatusFilter = "all" | "completed" | "refund" | "void";

// md+: baris jadi tabel — waktu · transaksi · pelanggan · metode · status · total.
const COLS =
  "md:grid md:grid-cols-[4.5rem_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_8.5rem_8.5rem_1rem] md:items-center md:gap-4";

function shiftDate(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return localIsoDate(new Date(y, m - 1, d + days));
}

function dateLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const methodsOf = (r: TransactionHistoryRow) =>
  [...new Set(r.payments.map((p) => (p.is_receivable ? "Kasbon" : p.channel_name_snapshot)))];
const isRefundRow = (r: TransactionHistoryRow) => r.transaction_type === "refund";

function matchesStatus(r: TransactionHistoryRow, filter: StatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "void") return r.status === "void";
  if (filter === "refund") return isRefundRow(r) || r.status === "refunded" || r.status === "partially_refunded";
  return !isRefundRow(r) && r.status === "completed";
}

export default function HistoryPage() {
  const outlet = useActiveOutlet();
  const today = todayIso();
  const [date, setDate] = useState(today);
  const [rows, setRows] = useState<TransactionHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [method, setMethod] = useState("all");
  const searchRef = useRef<HTMLInputElement>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!outlet || !date) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        setRows(await apiClient.get<TransactionHistoryRow[]>(`/transactions?outlet_id=${outlet.id}&date=${date}`));
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Gagal memuat riwayat transaksi.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [outlet, date],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Hari ini: transaksi baru masuk terus — segarkan saat tab kembali aktif & tiap menit.
  useEffect(() => {
    if (date !== today) return;
    const refresh = () => {
      if (document.visibilityState === "visible") void load(true);
    };
    const timer = setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [date, today, load]);

  // "/" = cari (sama dengan kasir & Hold Order).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      searchRef.current?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const stats = useMemo(() => {
    const counted = rows.filter((r) => COUNTED_STATUSES.includes(r.status));
    const sales = counted.filter((r) => !isRefundRow(r));
    const refunds = rows.filter(isRefundRow);
    const voids = rows.filter((r) => r.status === "void");
    const net = addMoney(...counted.map((r) => r.total));
    return {
      net,
      saleCount: sales.length,
      average: sales.length ? Math.round(addMoney(...sales.map((r) => r.total)) / sales.length) : 0,
      refundCount: refunds.length,
      refundTotal: Math.abs(addMoney(...refunds.map((r) => r.total))),
      // Refund menyimpan diskon negatif, jadi ini diskon bersih hari itu.
      discountTotal: addMoney(...counted.map((r) => r.discount_total)),
      discountedCount: sales.filter((r) => Number(r.discount_total) > 0).length,
      voidCount: voids.length,
      voidTotal: addMoney(...voids.map((r) => r.total)),
    };
  }, [rows]);

  const methodOptions = useMemo(() => [...new Set(rows.flatMap(methodsOf))].sort(), [rows]);

  const statusCounts = useMemo(
    () => ({
      all: rows.length,
      completed: rows.filter((r) => matchesStatus(r, "completed")).length,
      refund: rows.filter((r) => matchesStatus(r, "refund")).length,
      void: rows.filter((r) => matchesStatus(r, "void")).length,
    }),
    [rows],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (!matchesStatus(r, status)) return false;
      if (method !== "all" && !methodsOf(r).includes(method)) return false;
      if (!q) return true;
      return [r.transaction_number, r.customer?.name, r.reference_transaction?.transaction_number, ...methodsOf(r)].some(
        (v) => v?.toLowerCase().includes(q),
      );
    });
  }, [rows, query, status, method]);

  const filtered = query.trim() !== "" || status !== "all" || method !== "all";
  function resetFilters() {
    setQuery("");
    setStatus("all");
    setMethod("all");
  }

  function changeDate(next: string) {
    if (!next || next > today) return;
    setDate(next);
    resetFilters();
  }

  const yesterday = shiftDate(today, -1);

  return (
    <Page width="full">
      <PageHeader
        title="Riwayat Transaksi"
        description="Penjualan & refund per hari — buka transaksi untuk cetak ulang, kirim WhatsApp, refund, atau membatalkan"
        action={
          <Link href="/transactions" className={buttonVariants({ variant: "outline" })}>
            <ShoppingCart className="h-4 w-4" /> Ke Kasir
          </Link>
        }
      />

      {/* Navigasi tanggal */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            className="shrink-0 rounded-xl"
            aria-label="Hari sebelumnya"
            onClick={() => changeDate(shiftDate(date, -1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <label className="relative flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xl border border-input bg-card px-3 text-sm font-medium focus-within:ring-2 focus-within:ring-ring sm:w-72 sm:flex-none">
            <CalendarDays aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{dateLabel(date)}</span>
            <input
              type="date"
              aria-label="Pilih tanggal"
              value={date}
              max={today}
              onChange={(e) => changeDate(e.target.value)}
              onClick={(e) => e.currentTarget.showPicker?.()}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
          <Button
            variant="outline"
            size="icon"
            className="shrink-0 rounded-xl"
            aria-label="Hari berikutnya"
            disabled={date >= today}
            onClick={() => changeDate(shiftDate(date, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <DateChip active={date === today} onClick={() => changeDate(today)}>
            Hari ini
          </DateChip>
          <DateChip active={date === yesterday} onClick={() => changeDate(yesterday)}>
            Kemarin
          </DateChip>
          <Tooltip content={date === today ? "Muat ulang · otomatis tiap menit" : "Muat ulang"}>
            <Button
              variant="outline"
              size="icon"
              className="rounded-xl"
              aria-label="Muat ulang riwayat"
              disabled={loading || refreshing}
              onClick={() => void load(true)}
            >
              <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
            </Button>
          </Tooltip>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>{error}</span>
          <Button size="sm" variant="outline" onClick={() => void load()}>
            Coba lagi
          </Button>
        </div>
      )}

      {loading ? (
        <HistorySkeleton />
      ) : rows.length === 0 && !error ? (
        <EmptyState
          icon={History}
          title={date === today ? "Belum ada transaksi hari ini" : "Tidak ada transaksi"}
          description={
            date === today
              ? "Penjualan yang disimpan dari kasir akan muncul di sini."
              : `Tidak ada penjualan pada ${dateLabel(date)}.`
          }
          action={
            date === today ? (
              <Link href="/transactions" className={cn(buttonVariants({ size: "sm" }), "rounded-lg")}>
                <ShoppingCart className="h-4 w-4" /> Buka Kasir
              </Link>
            ) : (
              <Button size="sm" variant="outline" onClick={() => changeDate(today)}>
                Lihat hari ini
              </Button>
            )
          }
        />
      ) : rows.length > 0 ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <StatCard
              label="Penjualan bersih"
              value={formatCurrency(stats.net)}
              hint={stats.refundTotal > 0 ? `Setelah refund ${formatCurrency(stats.refundTotal)}` : "Belum ada refund"}
            />
            <StatCard
              label="Transaksi"
              value={String(stats.saleCount)}
              hint={stats.saleCount ? `Rata-rata ${formatCurrency(stats.average)}` : undefined}
            />
            <StatCard
              label="Total diskon"
              value={formatCurrency(stats.discountTotal)}
              hint={stats.discountedCount ? `Dari ${stats.discountedCount} transaksi` : "Tidak ada diskon"}
            />
            <StatCard
              label="Refund"
              value={String(stats.refundCount)}
              hint={stats.refundCount ? formatCurrency(stats.refundTotal) : "Tidak ada"}
            />
            <StatCard
              label="Dibatalkan"
              value={String(stats.voidCount)}
              hint={stats.voidCount ? `${formatCurrency(stats.voidTotal)} tidak dihitung` : "Tidak ada"}
              accent={stats.voidCount ? "negative" : undefined}
            />
          </div>

          {/* Filter */}
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
            <div className="relative xl:w-[26rem]">
              <Search
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && query) {
                    e.preventDefault();
                    setQuery("");
                  }
                }}
                placeholder="Cari no. transaksi, pelanggan, atau metode…"
                aria-label="Cari transaksi"
                className="h-10 w-full rounded-xl border border-input bg-card pl-9 pr-12 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    searchRef.current?.focus();
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : (
                <Kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 sm:inline-flex">/</Kbd>
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
              {/* Ponsel: chip meluap → bisa digeser, tepinya memudar sebagai petunjuk. */}
              <ScrollFade label="Filter status" activeKey={status} className="gap-1.5">
                {(
                  [
                    ["all", "Semua"],
                    ["completed", "Selesai"],
                    ["refund", "Refund"],
                    ["void", "Dibatalkan"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={status === value}
                    onClick={() => setStatus(value)}
                    className={cn(
                      "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors",
                      status === value
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
                    )}
                  >
                    {label}
                    <span
                      className={cn(
                        "rounded-full px-1.5 text-xs tabular-nums",
                        status === value ? "bg-primary-foreground/20" : "bg-muted",
                      )}
                    >
                      {statusCounts[value]}
                    </span>
                  </button>
                ))}
              </ScrollFade>
              {methodOptions.length > 1 && (
                <Select
                  aria-label="Filter metode pembayaran"
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="h-10 rounded-xl sm:ml-auto sm:w-48"
                >
                  <option value="all">Semua metode</option>
                  {methodOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Tidak ada transaksi yang cocok"
              description="Ubah kata kunci atau filter untuk melihat transaksi lain."
              action={
                <Button size="sm" variant="outline" onClick={resetFilters}>
                  Reset filter
                </Button>
              }
            />
          ) : (
            <section aria-label="Daftar transaksi" className="overflow-hidden rounded-2xl border border-border bg-card">
              <div
                aria-hidden
                className={cn(
                  "hidden border-b border-border bg-muted/30 px-4 py-2.5 text-xs font-medium text-muted-foreground",
                  COLS,
                )}
              >
                <span>Waktu</span>
                <span>Transaksi</span>
                <span>Pelanggan</span>
                <span>Metode</span>
                <span>Status</span>
                <span className="text-right">Total</span>
                <span />
              </div>
              <ul className="divide-y divide-border">
                {visible.map((r) => (
                  <li key={r.id}>
                    <HistoryRow row={r} />
                  </li>
                ))}
              </ul>
              <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/30 px-4 py-3 text-sm">
                <span className="text-muted-foreground">
                  {filtered ? `${visible.length} dari ${rows.length} transaksi` : `${rows.length} transaksi`}
                  {filtered && (
                    <button type="button" onClick={resetFilters} className="ml-2 font-medium text-primary hover:underline">
                      Reset filter
                    </button>
                  )}
                </span>
                <span className="text-muted-foreground">
                  {filtered ? "Total ditampilkan" : "Bersih"}{" "}
                  <span className="font-semibold tabular-nums text-foreground">
                    {formatCurrency(
                      filtered
                        ? addMoney(...visible.filter((r) => COUNTED_STATUSES.includes(r.status)).map((r) => r.total))
                        : stats.net,
                    )}
                  </span>
                </span>
              </div>
            </section>
          )}
        </>
      ) : null}
    </Page>
  );
}

function DateChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-10 rounded-xl border px-3.5 text-sm font-medium transition-colors",
        active
          ? "border-primary bg-primary/5 text-primary"
          : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function HistoryRow({ row: r }: { row: TransactionHistoryRow }) {
  const voided = r.status === "void";
  const isRefund = isRefundRow(r);
  const methods = methodsOf(r);
  const kasbon = methods.includes("Kasbon");
  const badge = isRefund ? (
    <Badge variant="info">
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      Struk refund
    </Badge>
  ) : (
    <Badge variant={TRANSACTION_STATUS_VARIANT[r.status] ?? "muted"}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {TRANSACTION_STATUS_LABEL[r.status] ?? r.status}
    </Badge>
  );
  const sub = isRefund && r.reference_transaction ? `Untuk ${r.reference_transaction.transaction_number}` : null;

  return (
    <Link
      href={`/receipt/${r.id}`}
      className={cn(
        "flex items-start gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none",
        COLS,
      )}
    >
      {/* Ponsel: dua baris ringkas */}
      <div className="min-w-0 flex-1 md:hidden">
        <p className="truncate font-medium">
          <span className="tabular-nums text-muted-foreground">{timeOf(r.created_at)}</span>
          {" · "}
          {shortOrderNumber(r.transaction_number)}
          {r.customer?.name && <span className="font-normal"> · {r.customer.name}</span>}
        </p>
        <p className="truncate text-xs text-muted-foreground">{[methods.join(" + "), sub].filter(Boolean).join(" · ")}</p>
        {voided && r.void_reason && <p className="truncate text-xs text-destructive">Alasan: {r.void_reason}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 md:hidden">
        <span className={cn("tabular-nums", voided ? "text-muted-foreground line-through" : "font-semibold")}>
          {formatCurrency(r.total)}
        </span>
        {badge}
      </div>

      {/* md+: kolom tabel */}
      <span className="hidden tabular-nums text-muted-foreground md:block">{timeOf(r.created_at)}</span>
      <span className="hidden min-w-0 md:block">
        <span className="block truncate font-medium">{shortOrderNumber(r.transaction_number)}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {sub ?? r.transaction_number}
        </span>
      </span>
      <span className={cn("hidden truncate md:block", !r.customer?.name && "text-muted-foreground")}>
        {r.customer?.name ?? "Umum"}
      </span>
      <span className="hidden min-w-0 md:flex md:items-center md:gap-1.5">
        <span className="truncate">{methods.filter((m) => m !== "Kasbon").join(" + ") || (kasbon ? "" : "—")}</span>
        {kasbon && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">
            <NotebookPen aria-hidden className="h-3 w-3" /> Kasbon
          </span>
        )}
      </span>
      <span className="hidden min-w-0 md:block">
        <Tooltip content={voided && r.void_reason ? `Alasan: ${r.void_reason}` : null}>{badge}</Tooltip>
      </span>
      <span
        className={cn(
          "hidden text-right tabular-nums md:block",
          voided ? "text-muted-foreground line-through" : "font-semibold",
          isRefund && !voided && "text-warning",
        )}
      >
        {formatCurrency(r.total)}
      </span>
      <ChevronRight aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground md:mt-0" />
    </Link>
  );
}

function HistorySkeleton() {
  return (
    <SkeletonRegion label="Memuat riwayat transaksi" className="flex flex-col gap-6">
      <SkeletonStatCards count={5} className="grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5" />
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <Skeleton className="h-10 rounded-xl xl:w-[26rem]" />
        <div className="flex gap-1.5">
          {["w-20", "w-24", "w-20", "w-28"].map((w, i) => (
            <Skeleton key={i} className={cn("h-9 rounded-full", w)} />
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className={cn("hidden border-b border-border bg-muted/30 px-4 py-3", COLS)}>
          {["w-10", "w-16", "w-16", "w-14", "w-12"].map((w, i) => (
            <Skeleton key={i} className={cn("h-3", w)} />
          ))}
          <Skeleton className="ml-auto h-3 w-10" />
          <span />
        </div>
        <div className="divide-y divide-border">
          {["w-2/5", "w-1/3", "w-1/2", "w-1/3", "w-2/5", "w-1/4"].map((w, i) => (
            <div key={i} className={cn("flex items-center gap-3 px-4 py-3.5", COLS)}>
              <div className="flex flex-1 flex-col gap-1.5 md:hidden">
                <Skeleton className={cn("h-3.5", w)} />
                <Skeleton className="h-3 w-24" />
              </div>
              <div className="flex flex-col items-end gap-1.5 md:hidden">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <Skeleton className="hidden h-3.5 w-10 md:block" />
              <div className="hidden flex-col gap-1.5 md:flex">
                <Skeleton className="h-3.5 w-14" />
                <Skeleton className="h-3 w-40" />
              </div>
              <Skeleton className={cn("hidden h-3.5 md:block", w)} />
              <Skeleton className="hidden h-3.5 w-16 md:block" />
              <Skeleton className="hidden h-5 w-20 rounded-full md:block" />
              <Skeleton className="ml-auto hidden h-3.5 w-20 md:block" />
              <span className="hidden md:block" />
            </div>
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}
