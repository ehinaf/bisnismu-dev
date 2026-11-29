"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ReceiptText, RefreshCw, Search, SearchX, ShoppingCart, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Kbd } from "@/components/ui/kbd";
import { Select } from "@/components/ui/select";
import { Skeleton, SkeletonRegion, SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { Tooltip } from "@/components/ui/tooltip";
import { HeldOrderCard, HeldOrderCardSkeleton } from "@/components/orders/held-order-card";
import { formatCurrency } from "@/lib/format";
import { elapsedLabel } from "@/lib/elapsed";
import { addMoney } from "@/lib/money";
import { billMatches, holdAge, HOLD_LONG_MINUTES, shortOrderNumber } from "@/lib/held-orders";
import { cn } from "@/lib/utils";
import type { OpenBillTransaction } from "@/lib/types";

type SortKey = "oldest" | "newest" | "total";

// Kolom mengikuti lebar: kartu min. 21rem → 1 kolom ponsel, 2 tablet,
// 3 di 1366px, 4 di 1920px (halaman memakai Page width="full").
const GRID = "grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))]";

// Daftar order yang ditahan (F8 di kasir). Mode "page" = halaman Hold Order
// penuh (ringkasan + toolbar); mode "section" = bagian "Order tanpa meja" di
// halaman Meja & Order.
export function HeldOrdersBoard({
  bills,
  loading,
  refreshing,
  updatedAt,
  now,
  onRefresh,
  mode,
}: {
  bills: OpenBillTransaction[];
  loading: boolean;
  refreshing: boolean;
  updatedAt: number | null;
  now: number;
  onRefresh: () => void;
  mode: "page" | "section";
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("oldest");
  const searchRef = useRef<HTMLInputElement>(null);

  // "/" memfokuskan pencarian (sama dengan layar kasir).
  useEffect(() => {
    if (mode !== "page") return;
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
  }, [mode]);

  const visible = useMemo(() => {
    const list = bills.filter((b) => billMatches(b, query));
    const time = (b: OpenBillTransaction) => Date.parse(b.created_at);
    if (sort === "oldest") list.sort((a, b) => time(a) - time(b));
    else if (sort === "newest") list.sort((a, b) => time(b) - time(a));
    else list.sort((a, b) => Number(b.total) - Number(a.total));
    return list;
  }, [bills, query, sort]);

  const stats = useMemo(() => {
    const total = addMoney(...bills.map((b) => b.total));
    const oldest = bills.reduce<OpenBillTransaction | null>(
      (min, b) => (!min || Date.parse(b.created_at) < Date.parse(min.created_at) ? b : min),
      null,
    );
    const waitingLong = bills.filter((b) => holdAge(b.created_at, now) !== "fresh").length;
    return { total, oldest, waitingLong };
  }, [bills, now]);

  const updatedLabel = updatedAt
    ? new Date(updatedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
    : null;

  if (loading) {
    return (
      <SkeletonRegion label="Memuat order" className="flex flex-col gap-4">
        {mode === "page" && (
          <>
            {/* Ponsel: strip ringkas */}
            <div className="grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-card py-2.5 sm:hidden">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex flex-col items-center gap-1.5 px-2">
                  <Skeleton className="h-2.5 w-12" />
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </div>
            <SkeletonStatCards count={3} className="hidden sm:grid sm:grid-cols-3" />
            {/* Toolbar: cari kiri, urutkan + muat ulang kanan */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Skeleton className="h-10 flex-1 rounded-xl sm:max-w-xl" />
              <div className="flex items-center gap-2 sm:ml-auto">
                <Skeleton className="h-10 flex-1 rounded-xl sm:w-48 sm:flex-none" />
                <Skeleton className="h-10 w-10 rounded-xl" />
              </div>
            </div>
          </>
        )}
        {mode === "section" && <Skeleton className="h-4 w-36" />}
        <div className={GRID}>
          {Array.from({ length: mode === "page" ? 8 : 4 }).map((_, i) => (
            <HeldOrderCardSkeleton key={i} />
          ))}
        </div>
      </SkeletonRegion>
    );
  }

  if (bills.length === 0) {
    if (mode === "section") return null;
    return (
      <EmptyState
        icon={ReceiptText}
        title="Belum ada order yang ditahan"
        description="Di kasir, tekan Hold Order (F8) untuk menyimpan pesanan sementara — misalnya pelanggan belum siap bayar. Order muncul di sini untuk dilanjutkan atau dibayar."
        action={
          <Link href="/transactions" className={cn(buttonVariants({ size: "sm" }), "rounded-lg")}>
            <ShoppingCart className="h-4 w-4" /> Buka Kasir
          </Link>
        }
      />
    );
  }

  return (
    <section aria-label="Order yang ditahan" className="flex flex-col gap-4">
      {mode === "page" && (
        // Ponsel: satu strip ringkas supaya kartu order langsung terlihat.
        <dl className="grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-card py-2.5 text-center sm:hidden">
          <div className="px-2">
            <dt className="text-[11px] text-muted-foreground">Order</dt>
            <dd className="text-base font-semibold">{bills.length}</dd>
          </div>
          <div className="min-w-0 px-2">
            <dt className="text-[11px] text-muted-foreground">Belum dibayar</dt>
            <dd className="truncate text-base font-semibold tabular-nums">{formatCurrency(stats.total)}</dd>
          </div>
          <div className="px-2">
            <dt className="text-[11px] text-muted-foreground">Terlama</dt>
            <dd
              className={cn(
                "text-base font-semibold",
                stats.oldest && holdAge(stats.oldest.created_at, now) === "stale" && "text-destructive",
              )}
            >
              {stats.oldest ? elapsedLabel(stats.oldest.created_at, now) : "—"}
            </dd>
          </div>
        </dl>
      )}
      {mode === "page" && (
        <div className="hidden grid-cols-3 gap-3 sm:grid">
          <StatCard
            label="Order ditahan"
            value={String(bills.length)}
            hint={
              stats.waitingLong > 0
                ? `${stats.waitingLong} menunggu lebih dari ${HOLD_LONG_MINUTES} mnt`
                : "Semua masih baru"
            }
          />
          <StatCard label="Nilai belum dibayar" value={formatCurrency(stats.total)} hint="Total semua order ditahan" />
          <StatCard
            label="Paling lama menunggu"
            value={stats.oldest ? elapsedLabel(stats.oldest.created_at, now) : "—"}
            hint={
              stats.oldest
                ? `${shortOrderNumber(stats.oldest.transaction_number)} · ${stats.oldest.customer?.name ?? "Pelanggan umum"}`
                : undefined
            }
            accent={stats.oldest && holdAge(stats.oldest.created_at, now) === "stale" ? "negative" : undefined}
          />
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {mode === "section" && (
          <h2 className="mr-auto text-sm font-semibold">
            Order tanpa meja <span className="font-normal text-muted-foreground">({bills.length})</span>
          </h2>
        )}
        {mode === "page" && (
          <div className="relative flex-1 sm:max-w-xl">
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
              placeholder="Cari no. order, pelanggan, HP, atau item…"
              aria-label="Cari order"
              className="h-10 w-full rounded-xl border border-input bg-card pl-9 pr-16 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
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
        )}
        <div className="flex items-center gap-2 sm:ml-auto">
          <Select
            aria-label="Urutkan order"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="h-10 w-full rounded-xl sm:w-48"
          >
            <option value="oldest">Terlama dulu</option>
            <option value="newest">Terbaru dulu</option>
            <option value="total">Total terbesar</option>
          </Select>
          <Tooltip content={updatedLabel ? `Diperbarui ${updatedLabel} · otomatis tiap 30 detik` : "Muat ulang"}>
            <Button
              variant="outline"
              size="icon"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="Muat ulang daftar order"
              className="shrink-0 rounded-xl"
            >
              <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
            </Button>
          </Tooltip>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Tidak ada order yang cocok"
          description={`Tidak ditemukan order untuk "${query.trim()}".`}
          action={
            <Button size="sm" variant="outline" onClick={() => setQuery("")}>
              Hapus pencarian
            </Button>
          }
        />
      ) : (
        <>
          {query.trim() && (
            <p className="-mt-1 text-xs text-muted-foreground" aria-live="polite">
              {visible.length} dari {bills.length} order
            </p>
          )}
          <div className={GRID}>
            {visible.map((bill) => (
              <HeldOrderCard key={bill.id} bill={bill} now={now} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
