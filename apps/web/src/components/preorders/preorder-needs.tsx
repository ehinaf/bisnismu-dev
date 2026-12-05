"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChefHat, Printer, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants, Button } from "@/components/ui/button";
import { DateRangeFilter, type DateRange } from "@/components/ui/date-range";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { daysAgoIso, todayIso } from "@/lib/dates";
import { formatCurrency } from "@/lib/format";
import { addMoney, multiplyMoney } from "@/lib/money";
import { dayLabel, timeLabel } from "@/lib/preorders";
import { formatQuantity } from "@/lib/stock";
import { cn } from "@/lib/utils";
import type { PreorderNeeds } from "@/lib/types";

// daysAgoIso(-n) = n hari ke depan.
const PRESETS = [
  { label: "Hari ini", range: () => ({ from: todayIso(), to: todayIso() }) },
  { label: "Besok", range: () => ({ from: daysAgoIso(-1), to: daysAgoIso(-1) }) },
  { label: "3 hari", range: () => ({ from: todayIso(), to: daysAgoIso(-2) }) },
  { label: "7 hari", range: () => ({ from: todayIso(), to: daysAgoIso(-6) }) },
];

type Material = PreorderNeeds["materials"][number];

/** Jumlah beli: satuan utuh dibulatkan ke atas (2,3 butir → 3). */
const buyQuantity = (m: Material) => {
  const shortage = Number(m.shortage);
  return m.unit?.allow_decimal ? shortage : Math.ceil(shortage);
};

const unitOf = (m: Material) => (m.unit?.symbol ? ` ${m.unit.symbol}` : "");

// Rekap produksi pesanan aktif: berapa menu yang dibuat, bahan apa saja yang
// terpakai (resep, isi paket, bahan pilihan tambahan) dibanding stok sekarang,
// lalu kekurangannya bisa langsung dijadikan pembelian.
export function PreorderNeedsPanel({ outlet, canPurchase }: { outlet: { id: string; name: string }; canPurchase: boolean }) {
  const [range, setRange] = useState<DateRange>(PRESETS[1].range());
  const [data, setData] = useState<PreorderNeeds | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setData(null);
    setError(null);
    const params = new URLSearchParams({ outlet_id: outlet.id, from: range.from, to: range.to });
    try {
      const result = await apiClient.get<PreorderNeeds>(`/preorders/needs?${params.toString()}`);
      if (request === latest.current) setData(result);
    } catch (err) {
      if (request === latest.current) setError(err instanceof ApiError ? err.message : "Gagal menghitung kebutuhan.");
    }
  }, [outlet.id, range.from, range.to]);

  useEffect(() => {
    void load();
  }, [load]);

  const short = (data?.materials ?? []).filter((m) => Number(m.shortage) > 0);
  const purchasable = short.filter((m) => m.inventory_id);
  const shortCost = addMoney(0, ...short.map((m) => multiplyMoney(m.unit_cost, buyQuantity(m))));
  const purchaseHref = `/purchases/new?needs=${purchasable.map((m) => `${m.inventory_id}~${buyQuantity(m)}`).join(",")}`;
  const sameDay = range.from === range.to;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 print:hidden lg:flex-row lg:items-center lg:justify-between">
        <DateRangeFilter value={range} onChange={setRange} presets={PRESETS} idPrefix="needs-range" allowFuture />
        <Button variant="outline" onClick={() => window.print()} disabled={!data || data.orders.length === 0}>
          <Printer className="h-4 w-4" /> Cetak daftar
        </Button>
      </div>

      {/* Judul untuk hasil cetak dapur. */}
      <h2 className="hidden text-lg font-semibold print:block">
        Kebutuhan produksi {outlet.name} — {sameDay ? dayLabel(`${range.from}T12:00:00`) : `${range.from} s/d ${range.to}`}
      </h2>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {!data && !error ? (
        <SkeletonRegion label="Menghitung kebutuhan">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <Skeleton className="h-56 rounded-xl" />
            <Skeleton className="h-56 rounded-xl" />
          </div>
        </SkeletonRegion>
      ) : data && data.orders.length === 0 ? (
        <EmptyState
          icon={ChefHat}
          title="Tidak ada pesanan aktif di tanggal ini"
          description="Pilih rentang lain. Pesanan yang sudah selesai atau dibatalkan tidak dihitung."
        />
      ) : (
        data && (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className="flex flex-col gap-4">
              <section className="rounded-xl border border-border bg-card">
                <header className="flex items-baseline justify-between border-b border-border px-4 py-3">
                  <h3 className="text-sm font-semibold">Menu yang dibuat</h3>
                  <span className="text-xs text-muted-foreground">{data.orders.length} pesanan</span>
                </header>
                <ul className="divide-y divide-border">
                  {data.menu.map((m) => (
                    <li key={`${m.item_id}:${m.variant_id ?? ""}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                      <span className="min-w-0 truncate">{m.name}</span>
                      <span className="shrink-0 font-semibold tabular-nums">{formatQuantity(m.quantity)}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="rounded-xl border border-border bg-card">
                <header className="border-b border-border px-4 py-3">
                  <h3 className="text-sm font-semibold">Pesanan yang dihitung</h3>
                </header>
                <ul className="divide-y divide-border">
                  {data.orders.map((o) => (
                    <li key={o.id}>
                      <Link
                        href={`/preorders/${o.id}`}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-muted/40 print:pointer-events-none"
                      >
                        <span className="min-w-0 truncate">
                          <span className="font-medium">{o.customer?.name ?? "Tanpa pelanggan"}</span>
                          <span className="text-muted-foreground"> · {o.transaction_number}</span>
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {sameDay ? "" : `${dayLabel(o.scheduled_at)} `}
                          {timeLabel(o.scheduled_at)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <section className="rounded-xl border border-border bg-card">
              <header className="flex flex-col gap-2 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-semibold">Bahan &amp; barang</h3>
                  <p className="text-xs text-muted-foreground">Dari resep, isi paket, dan pilihan tambahan — dibanding stok {outlet.name} sekarang.</p>
                </div>
                {canPurchase && purchasable.length > 0 && (
                  <Link href={purchaseHref} className={cn(buttonVariants({ size: "sm" }), "shrink-0 rounded-lg print:hidden")}>
                    <Truck className="h-4 w-4" /> Beli kekurangan ({purchasable.length})
                  </Link>
                )}
              </header>
              {data.materials.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">
                  Menu di pesanan ini tidak memakai stok. Atur resep di Produk supaya bahan ikut terhitung.
                </p>
              ) : (
                <>
                  <div className="hidden grid-cols-[minmax(0,1fr)_6.5rem_6.5rem_7rem] gap-3 border-b border-border px-4 py-2 text-xs font-medium text-muted-foreground md:grid">
                    <span>Bahan</span>
                    <span className="text-right">Butuh</span>
                    <span className="text-right">Stok</span>
                    <span className="text-right">Kurang</span>
                  </div>
                  <ul className="divide-y divide-border">
                    {data.materials.map((m) => {
                      const lacking = Number(m.shortage) > 0;
                      return (
                        <li
                          key={`${m.item_id}:${m.variant_id ?? ""}`}
                          className="grid grid-cols-2 gap-x-3 gap-y-1 px-4 py-2.5 text-sm md:grid-cols-[minmax(0,1fr)_6.5rem_6.5rem_7rem] md:items-center"
                        >
                          <span className="col-span-2 min-w-0 truncate font-medium md:col-span-1">
                            {m.name}
                            {m.variant_name ? ` — ${m.variant_name}` : ""}
                          </span>
                          <span className="tabular-nums text-muted-foreground md:text-right md:text-foreground">
                            <span className="md:hidden">Butuh </span>
                            {formatQuantity(m.required)}
                            {unitOf(m)}
                          </span>
                          <span className="text-right tabular-nums text-muted-foreground">
                            <span className="md:hidden">Stok </span>
                            {formatQuantity(m.on_hand)}
                            {unitOf(m)}
                          </span>
                          <span className="col-span-2 text-right md:col-span-1">
                            {lacking ? (
                              <Badge variant="danger" className="tabular-nums">
                                {formatQuantity(m.shortage)}
                                {unitOf(m)}
                              </Badge>
                            ) : (
                              <Badge variant="success">Cukup</Badge>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  {short.length > 0 && (
                    <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
                      {short.length} bahan kurang · perkiraan belanja {formatCurrency(shortCost)} (HPP rata-rata).
                      {short.length > purchasable.length && " Bahan yang belum pernah distok di outlet ini perlu ditambahkan manual di Pembelian."}
                    </p>
                  )}
                </>
              )}
            </section>
          </div>
        )
      )}
    </div>
  );
}
