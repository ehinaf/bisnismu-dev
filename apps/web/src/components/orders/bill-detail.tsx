"use client";

import type { CSSProperties } from "react";
import { ArrowRightLeft, Ban, CalendarClock, Hash, LayoutGrid, Plus, StickyNote, UserRound, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip } from "@/components/ui/tooltip";
import { CustomerAvatar, HoldAgeBadge } from "@/components/orders/held-order-card";
import { DiscountLines } from "@/components/pos/discount-lines";
import { categoryHue, productInitials } from "@/lib/category-colors";
import { formatCurrency } from "@/lib/format";
import { formatQuantity } from "@/lib/stock";
import { addMoney } from "@/lib/money";
import { billItemCount, holdTimeLabel, itemOptionsLabel } from "@/lib/held-orders";
import { cn } from "@/lib/utils";
import type { CheckoutQuote, DiningTable, OpenBillTransaction } from "@/lib/types";
import { assetUrl } from "@/lib/api-client";

type Thumb = { categoryId: string | null; imageUrl: string | null };

// md+: baris item jadi tabel (thumb · item · jml · harga · subtotal) supaya di
// halaman lebar angka tetap sejajar dan tidak jauh dari namanya.
const ITEM_COLS = "md:grid md:grid-cols-[2.75rem_minmax(0,1fr)_4.5rem_8rem_8rem] md:items-center md:gap-4";
const LAYOUT = "grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start 2xl:grid-cols-[minmax(0,1fr)_24rem]";

// Detail order yang ditahan / open bill meja: kiri rincian item, kanan ringkasan
// total + aksi (Bayar, Tambah item, Batalkan) dan info order. Ponsel: ringkasan
// dulu supaya tombol Bayar langsung terlihat.
export function BillDetail({
  bill,
  table,
  now,
  thumbs,
  closeQuote,
  quoteLoading,
  canVoid,
  onPay,
  onAddItems,
  onCancel,
  onSeating,
}: {
  bill: OpenBillTransaction;
  table: DiningTable | null;
  now: number;
  thumbs?: Map<string, Thumb>;
  closeQuote: CheckoutQuote | null;
  quoteLoading: boolean;
  canVoid: boolean;
  onPay: () => void;
  onAddItems: () => void;
  onCancel: () => void;
  /** Pindah meja / ubah jumlah tamu (meja), atau dudukkan order ditahan ke meja. Kosong = tanpa tombol. */
  onSeating?: () => void;
}) {
  const total = closeQuote ? Number(closeQuote.total) : Number(bill.total);
  const taxes = closeQuote ? addMoney(closeQuote.tax_total, closeQuote.service_charge_total) : 0;
  const rounding = closeQuote ? Number(closeQuote.rounding_adjustment) : 0;

  return (
    <div className={LAYOUT}>
      {/* Rincian pesanan */}
      <section aria-labelledby="bill-items-title" className="order-2 overflow-hidden rounded-2xl border border-border bg-card lg:order-1">
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="leading-tight">
            <h2 id="bill-items-title" className="text-base font-semibold">
              Rincian pesanan
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {bill.items.length} baris · {billItemCount(bill)} barang
            </p>
          </div>
          <Button variant="outline" size="sm" className="rounded-lg" onClick={onAddItems}>
            <Plus className="h-4 w-4" /> Tambah item
          </Button>
        </header>
        <div
          aria-hidden
          className={cn(
            "hidden border-b border-border bg-muted/30 px-4 py-2 text-xs font-medium text-muted-foreground",
            ITEM_COLS,
          )}
        >
          <span className="col-span-2">Item</span>
          <span className="text-right">Jml</span>
          <span className="text-right">Harga</span>
          <span className="text-right">Subtotal</span>
        </div>
        <ul className="divide-y divide-border">
          {bill.items.map((item) => {
            const options = itemOptionsLabel(item);
            const thumb = item.item_id ? thumbs?.get(item.item_id) : undefined;
            const hue = categoryHue(thumb?.categoryId ?? null);
            return (
              <li key={item.id} className={cn("flex items-start gap-3 px-4 py-3", ITEM_COLS)}>
                <span
                  aria-hidden
                  style={hue ? ({ "--cat": hue } as CSSProperties) : undefined}
                  className={cn(
                    "relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg text-xs font-semibold",
                    hue
                      ? "bg-[hsl(var(--cat)_55%/0.16)] text-[hsl(var(--cat)_30%)] dark:bg-[hsl(var(--cat)_55%/0.22)] dark:text-[hsl(var(--cat)_78%)]"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {thumb?.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={assetUrl(thumb.imageUrl)!} alt="" className="absolute inset-0 h-full w-full object-cover" />
                  ) : (
                    productInitials(item.item_name_snapshot)
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 break-words text-sm font-semibold leading-5 md:line-clamp-1">{item.item_name_snapshot}</p>
                  {options && <p className="truncate text-xs text-primary">{options}</p>}
                  {/* Ponsel: jumlah × harga di bawah nama; md+ punya kolom sendiri. */}
                  <p className="mt-0.5 text-xs tabular-nums text-muted-foreground md:hidden">
                    {formatQuantity(item.quantity)} × {formatCurrency(item.unit_price)}
                  </p>
                  {item.notes && <p className="mt-1 text-xs italic text-muted-foreground">“{item.notes}”</p>}
                </div>
                <span className="hidden text-right text-sm tabular-nums md:block">{formatQuantity(item.quantity)}</span>
                <span className="hidden text-right text-sm tabular-nums text-muted-foreground md:block">
                  {formatCurrency(item.unit_price)}
                </span>
                <span className="shrink-0 text-right text-sm font-semibold leading-5 tabular-nums">
                  {formatCurrency(item.subtotal)}
                </span>
              </li>
            );
          })}
        </ul>
        {/* Rincian total rata kanan (pola nota) — tidak membentang selebar kartu. */}
        <div className="border-t border-border bg-muted/30 px-4 py-3">
        <dl className="flex flex-col gap-1.5 text-sm md:ml-auto md:max-w-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="tabular-nums">{formatCurrency(closeQuote ? closeQuote.subtotal : bill.subtotal)}</dd>
          </div>
          {closeQuote && <DiscountLines quote={closeQuote} />}
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Pajak &amp; biaya</dt>
            <dd className="tabular-nums">{closeQuote ? formatCurrency(taxes) : quoteLoading ? "Menghitung…" : "—"}</dd>
          </div>
          {rounding !== 0 && (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Pembulatan</dt>
              <dd className="tabular-nums">{formatCurrency(rounding)}</dd>
            </div>
          )}
          <div className="mt-1 flex items-baseline justify-between border-t border-border pt-2">
            <dt className="font-semibold">Total</dt>
            <dd className="text-base font-bold tabular-nums">{formatCurrency(total)}</dd>
          </div>
        </dl>
        </div>
      </section>

      {/* Ringkasan & aksi */}
      {/* Ponsel: "contents" → ringkasan di atas, rincian di tengah, info di bawah. */}
      <div className="contents lg:sticky lg:top-4 lg:order-2 lg:flex lg:flex-col lg:gap-4">
        <section aria-label="Ringkasan pembayaran" className="order-1 flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-warning/10 px-2.5 py-0.5 text-xs font-medium text-warning">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
              {table ? "Open bill" : "Ditahan"}
            </span>
            <HoldAgeBadge createdAt={bill.created_at} now={now} />
          </div>
          <div className="rounded-xl border border-primary/15 bg-primary/5 px-4 py-3">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Total tagihan</p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-primary tabular-nums">{formatCurrency(total)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {quoteLoading
                ? "Menghitung diskon & pajak…"
                : closeQuote
                  ? "Sudah termasuk diskon otomatis & pajak bila dibayar sekarang."
                  : "Diskon & pajak dihitung saat pembayaran."}
            </p>
          </div>
          <button
            type="button"
            onClick={onPay}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-semibold text-primary-foreground shadow-sm shadow-primary/25 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <Wallet className="h-5 w-5" />
            Bayar
            <Kbd className="hidden border-primary-foreground/30 bg-primary-foreground/10 text-primary-foreground md:inline-flex">
              F9
            </Kbd>
          </button>
          <div className={cn("grid gap-2", canVoid ? "grid-cols-2" : "grid-cols-1")}>
            <Button variant="outline" className="h-10 rounded-xl" onClick={onAddItems}>
              <Plus className="h-4 w-4" /> Tambah item
            </Button>
            {canVoid && (
              <Button
                variant="outline"
                className="h-10 rounded-xl border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={onCancel}
              >
                <Ban className="h-4 w-4" /> Batalkan
              </Button>
            )}
          </div>
        </section>

        <section aria-labelledby="bill-info-title" className="order-3 rounded-2xl border border-border bg-card">
          <h2 id="bill-info-title" className="border-b border-border px-4 py-3 text-sm font-semibold">
            Info order
          </h2>
          <div className="flex items-center gap-3 px-4 pt-3">
            <CustomerAvatar name={bill.customer?.name} />
            <div className="min-w-0 flex-1 leading-tight">
              <p className={cn("truncate text-sm font-semibold", !bill.customer && "text-muted-foreground")}>
                {bill.customer?.name ?? "Pelanggan umum"}
              </p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {bill.customer
                  ? [bill.customer.phone, `${bill.customer.loyalty_points.toLocaleString("id-ID")} poin`]
                      .filter(Boolean)
                      .join(" · ")
                  : "Tanpa data pelanggan"}
              </p>
            </div>
          </div>
          <dl className="flex flex-col gap-2.5 px-4 py-3 text-sm">
            <InfoRow icon={CalendarClock} label="Ditahan">
              <Tooltip content={new Date(bill.created_at).toLocaleString("id-ID", { dateStyle: "full", timeStyle: "short" })}>
                <span>{holdTimeLabel(bill.created_at, now)}</span>
              </Tooltip>
            </InfoRow>
            <InfoRow icon={UserRound} label="Kasir">
              {bill.cashier?.name ?? "—"}
            </InfoRow>
            <InfoRow icon={Hash} label="No. order">
              <span className="font-mono text-xs">{bill.transaction_number}</span>
            </InfoRow>
            {(table || onSeating) && (
              <InfoRow icon={LayoutGrid} label="Meja">
                {table ? [table.name, table.area].filter(Boolean).join(" · ") : <span className="text-muted-foreground">Tanpa meja</span>}
              </InfoRow>
            )}
            {bill.guest_count || (table && onSeating) ? (
              <InfoRow icon={Users} label="Tamu">
                {bill.guest_count ? (
                  `${bill.guest_count} orang${table?.capacity ? ` · ${table.capacity} kursi` : ""}`
                ) : (
                  <span className="text-muted-foreground">Belum diisi</span>
                )}
              </InfoRow>
            ) : null}
          </dl>
          {onSeating && (
            <div className="px-4 pb-4">
              <Button variant="outline" className="h-10 w-full rounded-xl" onClick={onSeating}>
                {table ? <ArrowRightLeft className="h-4 w-4" /> : <LayoutGrid className="h-4 w-4" />}
                {table ? "Pindah meja / ubah tamu" : "Dudukkan ke meja"}
              </Button>
            </div>
          )}
          {bill.notes && (
            <div className="mx-4 mb-4 flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2.5 text-sm">
              <StickyNote aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">Catatan order</p>
                <p className="mt-0.5 whitespace-pre-line break-words">{bill.notes}</p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function InfoRow({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <Icon aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
      <dt className="w-20 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 truncate text-right font-medium">{children}</dd>
    </div>
  );
}

/** Skeleton halaman detail order — bentuk sama dengan BillDetail (tabel item, ringkasan, info). */
export function BillDetailSkeleton() {
  return (
    <SkeletonRegion label="Memuat order" className={LAYOUT}>
      <div className="order-2 overflow-hidden rounded-2xl border border-border bg-card lg:order-1">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>
        <div className={cn("hidden border-b border-border bg-muted/30 px-4 py-2.5", ITEM_COLS)}>
          <Skeleton className="col-span-2 h-3 w-12" />
          <Skeleton className="ml-auto h-3 w-8" />
          <Skeleton className="ml-auto h-3 w-12" />
          <Skeleton className="ml-auto h-3 w-14" />
        </div>
        <div className="divide-y divide-border">
          {["w-2/5", "w-1/3", "w-1/2"].map((w, i) => (
            <div key={i} className={cn("flex items-start gap-3 px-4 py-3", ITEM_COLS)}>
              <Skeleton className="h-11 w-11 shrink-0 rounded-lg" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className={cn("h-4", w)} />
                <Skeleton className="h-3 w-24 md:hidden" />
              </div>
              <Skeleton className="ml-auto hidden h-4 w-6 md:block" />
              <Skeleton className="ml-auto hidden h-4 w-16 md:block" />
              <Skeleton className="ml-auto h-4 w-16" />
            </div>
          ))}
        </div>
        <div className="border-t border-border bg-muted/30 px-4 py-3">
          <div className="flex flex-col gap-2 md:ml-auto md:max-w-sm">
            <div className="flex justify-between">
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-3.5 w-20" />
            </div>
            <div className="flex justify-between">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-3.5 w-14" />
            </div>
            <div className="mt-1 flex justify-between border-t border-border pt-2.5">
              <Skeleton className="h-4 w-12" />
              <Skeleton className="h-5 w-24" />
            </div>
          </div>
        </div>
      </div>

      <div className="contents lg:order-2 lg:flex lg:flex-col lg:gap-4">
        <div className="order-1 flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
          <div className="flex justify-between">
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <div className="flex flex-col gap-2 rounded-xl border border-border px-4 py-3">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-3 w-full" />
          </div>
          <Skeleton className="h-12 w-full rounded-xl" />
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-10 rounded-xl" />
            <Skeleton className="h-10 rounded-xl" />
          </div>
        </div>
        <div className="order-3 rounded-2xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3">
            <Skeleton className="h-4 w-20" />
          </div>
          <div className="flex items-center gap-3 px-4 pt-3">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-36" />
            </div>
          </div>
          <div className="flex flex-col gap-3 px-4 py-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-3">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-3.5 w-24" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}
