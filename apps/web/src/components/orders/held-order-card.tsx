"use client";

import Link from "next/link";
import { Clock, StickyNote, UserRound, Wallet } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/format";
import { formatQuantity } from "@/lib/stock";
import { cn } from "@/lib/utils";
import { elapsedLabel } from "@/lib/elapsed";
import {
  billItemCount,
  holdAge,
  holdTimeLabel,
  itemOptionsLabel,
  nameInitials,
  shortOrderNumber,
  type HoldAge,
} from "@/lib/held-orders";
import type { OpenBillTransaction } from "@/lib/types";

const PREVIEW_LINES = 3;

const AGE_STYLE: Record<HoldAge, string> = {
  fresh: "bg-muted text-muted-foreground",
  long: "bg-warning/10 text-warning",
  stale: "bg-destructive/10 text-destructive",
};

/** Penanda lama menunggu: teks lamanya + warna (kuning ≥ 30 mnt, merah ≥ 2 jam). */
export function HoldAgeBadge({ createdAt, now, className }: { createdAt: string; now: number; className?: string }) {
  const age = holdAge(createdAt, now);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
        AGE_STYLE[age],
        className,
      )}
    >
      <Clock aria-hidden className="h-3 w-3" />
      <span className="sr-only">Menunggu </span>
      {elapsedLabel(createdAt, now)}
      {age === "stale" && <span className="sr-only"> — sudah lama</span>}
    </span>
  );
}

export function CustomerAvatar({ name, className }: { name: string | null | undefined; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
        name ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
        className,
      )}
    >
      {name ? nameInitials(name) : <UserRound className="h-[18px] w-[18px]" />}
    </span>
  );
}

// Kartu satu order yang ditahan: siapa (pelanggan), sejak kapan, isi singkat,
// catatan, total — plus aksi utama Bayar. Bagian atas = tautan ke detail order.
export function HeldOrderCard({ bill, now }: { bill: OpenBillTransaction; now: number }) {
  const href = `/tables/order-${bill.id}`;
  const preview = bill.items.slice(0, PREVIEW_LINES);
  const hidden = bill.items.length - preview.length;
  const customerName = bill.customer?.name ?? null;

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-primary/40">
      <Link
        href={href}
        className="flex flex-1 flex-col gap-3 p-4 outline-none focus-visible:bg-muted/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        aria-label={`Buka order ${bill.transaction_number}${customerName ? ` atas nama ${customerName}` : ""}`}
      >
        {/* Siapa & sejak kapan */}
        <div className="flex items-start gap-3">
          <CustomerAvatar name={customerName} />
          <div className="min-w-0 flex-1 leading-tight">
            <p className={cn("truncate text-sm font-semibold", !customerName && "text-muted-foreground")}>
              {customerName ?? "Pelanggan umum"}
            </p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              <span className="font-medium text-foreground/70">{shortOrderNumber(bill.transaction_number)}</span>
              {" · "}ditahan {holdTimeLabel(bill.created_at, now)}
            </p>
          </div>
          <HoldAgeBadge createdAt={bill.created_at} now={now} />
        </div>

        {/* Isi order */}
        <ul className="flex flex-col gap-1.5 text-sm">
          {preview.map((item) => {
            const options = itemOptionsLabel(item);
            return (
              <li key={item.id} className="flex items-start gap-2">
                <span className="w-8 shrink-0 text-right font-medium tabular-nums text-muted-foreground">
                  {formatQuantity(item.quantity)}×
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{item.item_name_snapshot}</span>
                  {options && <span className="block truncate text-xs text-primary">{options}</span>}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{formatCurrency(item.subtotal)}</span>
              </li>
            );
          })}
          {hidden > 0 && (
            <li className="pl-10 text-xs font-medium text-muted-foreground">+{hidden} item lainnya</li>
          )}
        </ul>

        {bill.notes && (
          <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-2.5 py-2 text-xs text-foreground">
            <StickyNote aria-hidden className="mt-px h-3.5 w-3.5 shrink-0 text-warning" />
            <span className="line-clamp-2">{bill.notes}</span>
          </p>
        )}
      </Link>

      {/* Total & aksi */}
      <div className="flex items-center gap-3 border-t border-border bg-muted/30 px-4 py-3">
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-base font-bold tabular-nums">{formatCurrency(bill.total)}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {billItemCount(bill)} barang{bill.cashier ? ` · ${bill.cashier.name}` : ""}
          </p>
        </div>
        <Link
          href={`${href}?bayar=1`}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm shadow-primary/20 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Wallet aria-hidden className="h-4 w-4" />
          Bayar
        </Link>
      </div>
    </article>
  );
}

export function HeldOrderCardSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start gap-3">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-36" />
          </div>
          <Skeleton className="h-5 w-14 rounded-full" />
        </div>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-4/5" />
          <Skeleton className="h-3.5 w-3/5" />
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-3 w-16" />
        </div>
        <Skeleton className="h-10 w-24 rounded-xl" />
      </div>
    </div>
  );
}
