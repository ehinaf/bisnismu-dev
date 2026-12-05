"use client";

import Link from "next/link";
import { CalendarCheck, Plus, Users, Wallet } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import { HoldAgeBadge } from "@/components/orders/held-order-card";
import { formatCurrency } from "@/lib/format";
import { formatQuantity } from "@/lib/stock";
import { billItemCount, itemOptionsLabel } from "@/lib/held-orders";
import { effectiveTableStatus, TABLE_STATUS_LABEL } from "@/lib/tables";
import { cn } from "@/lib/utils";
import type { DiningTable, OpenBillTransaction, TableStatus } from "@/lib/types";

const PREVIEW_LINES = 2;

const STATUS_PILL: Record<TableStatus, string> = {
  available: "bg-success/10 text-success",
  occupied: "bg-warning/10 text-warning",
  reserved: "bg-info/10 text-info",
  inactive: "bg-muted text-muted-foreground",
};

const CARD_BORDER: Record<TableStatus, string> = {
  available: "border-border hover:border-primary/40",
  occupied: "border-warning/40 hover:border-warning/70",
  reserved: "border-info/40 hover:border-info/70",
  inactive: "border-dashed border-border bg-muted/30",
};

export function TableStatusPill({ status, className }: { status: TableStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
        STATUS_PILL[status],
        className,
      )}
    >
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {TABLE_STATUS_LABEL[status]}
    </span>
  );
}

/**
 * Kartu satu meja di denah. Terisi: siapa, berapa tamu, sejak kapan, isi
 * singkat, total + tombol Bayar. Kosong/dipesan: ajakan buka meja. Area utama
 * kartu = tautan ke detail meja; menu ⋯ (manajemen) dan Bayar terpisah supaya
 * tidak ada tombol di dalam tautan.
 */
export function TableCard({
  table,
  bill,
  now,
  menuItems,
}: {
  table: DiningTable;
  bill: OpenBillTransaction | undefined;
  now: number;
  /** Aksi kelola meja (hanya manajemen); kosong = tanpa menu. */
  menuItems?: RowMenuItem[];
}) {
  const status = effectiveTableStatus(table, bill);
  const href = `/tables/${table.id}`;
  const inactive = status === "inactive";
  const capacity = table.capacity ?? null;
  const preview = bill?.items.slice(0, PREVIEW_LINES) ?? [];
  const hiddenLines = (bill?.items.length ?? 0) - preview.length;

  const header = (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg font-semibold leading-tight tracking-tight">{table.name}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <TableStatusPill status={status} />
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Users aria-hidden className="h-3.5 w-3.5" />
            {bill?.guest_count
              ? `${bill.guest_count}${capacity ? `/${capacity}` : ""} tamu`
              : capacity
                ? `${capacity} kursi`
                : "—"}
          </span>
        </div>
      </div>
      {/* Ruang untuk menu ⋯ yang diletakkan absolut di atas tautan. */}
      {menuItems?.length ? <span aria-hidden className="h-9 w-7 shrink-0" /> : null}
    </div>
  );

  let body: React.ReactNode;
  if (bill) {
    body = (
      <>
        <div className="flex items-center justify-between gap-2">
          <p className={cn("min-w-0 truncate text-sm font-medium", !bill.customer && "text-muted-foreground")}>
            {bill.customer?.name ?? "Pelanggan umum"}
          </p>
          <HoldAgeBadge createdAt={bill.created_at} now={now} />
        </div>
        {preview.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm">
            {preview.map((item) => {
              const options = itemOptionsLabel(item);
              return (
                <li key={item.id} className="flex items-baseline gap-2">
                  <span className="w-7 shrink-0 text-right text-xs font-medium tabular-nums text-muted-foreground">
                    {formatQuantity(item.quantity)}×
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {item.item_name_snapshot}
                    {options && <span className="text-xs text-muted-foreground"> · {options}</span>}
                  </span>
                </li>
              );
            })}
            {hiddenLines > 0 && (
              <li className="pl-9 text-xs font-medium text-muted-foreground">+{hiddenLines} item lainnya</li>
            )}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Tamu sudah duduk, belum ada pesanan.</p>
        )}
      </>
    );
  } else {
    // Meja tanpa bill: area putus-putus yang mengisi kartu = ajakan buka meja
    // (tinggi kartu sebaris tetap sama dengan meja terisi di sebelahnya).
    body = (
      <>
        {status === "reserved" && (
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <CalendarCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-info" />
            Disiapkan untuk tamu reservasi.
          </p>
        )}
        <span
          className={cn(
            "flex min-h-[4.5rem] flex-1 items-center justify-center gap-2 rounded-xl border border-dashed text-sm font-medium transition-colors",
            inactive
              ? "border-muted-foreground/20 text-muted-foreground"
              : "border-muted-foreground/25 text-muted-foreground group-hover:border-primary/50 group-hover:bg-primary/5 group-hover:text-primary",
          )}
        >
          {inactive ? (
            "Nonaktif — tidak bisa dibuka"
          ) : (
            <>
              <Plus aria-hidden className="h-4 w-4" />
              {status === "reserved" ? "Dudukkan tamu" : "Buka meja"}
            </>
          )}
        </span>
      </>
    );
  }

  const main = (
    <div className="flex flex-1 flex-col gap-3 p-4">
      {header}
      {body}
    </div>
  );

  return (
    <article
      className={cn(
        // Tanpa overflow-hidden: menu ⋯ harus bisa keluar dari kartu.
        "relative flex min-h-[11.5rem] flex-col rounded-2xl border bg-card transition-colors",
        CARD_BORDER[status],
      )}
    >
      {inactive ? (
        <div className="flex flex-1 flex-col text-muted-foreground">{main}</div>
      ) : (
        <Link
          href={href}
          aria-label={`${table.name} — ${TABLE_STATUS_LABEL[status]}${bill ? `, tagihan ${formatCurrency(bill.total)}` : ""}`}
          className={cn(
            "group flex flex-1 flex-col outline-none focus-visible:bg-muted/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            bill ? "rounded-t-2xl" : "rounded-2xl",
          )}
        >
          {main}
        </Link>
      )}

      {menuItems && menuItems.length > 0 && (
        <div className="absolute right-2 top-2.5">
          <RowMenu label={`Kelola ${table.name}`} items={menuItems} />
        </div>
      )}

      {bill ? (
        <div className="flex items-center gap-3 rounded-b-2xl border-t border-border bg-muted/30 px-4 py-3">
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
      ) : null}
    </article>
  );
}

export function TableCardSkeleton() {
  return (
    <div className="flex min-h-[11.5rem] flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-24" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-5 w-16 rounded-full" />
          <Skeleton className="h-3 w-12" />
        </div>
      </div>
      <Skeleton className="min-h-[4.5rem] flex-1 rounded-xl" />
    </div>
  );
}
