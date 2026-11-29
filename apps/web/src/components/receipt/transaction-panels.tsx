"use client";

import Link from "next/link";
import { NotebookPen, Wallet } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { CHANNEL_ICONS } from "@/lib/payment-channels";
import { formatCurrency } from "@/lib/format";
import { formatQuantity } from "@/lib/stock";
import { addMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { TransactionDetail, TransactionStatus } from "@/lib/types";

const STATUS_LABEL: Partial<Record<TransactionStatus, string>> = {
  completed: "Selesai",
  void: "Dibatalkan",
  refunded: "Direfund",
  partially_refunded: "Refund sebagian",
};

const STATUS_VARIANT: Partial<Record<TransactionStatus, BadgeProps["variant"]>> = {
  completed: "success",
  void: "danger",
  refunded: "warning",
  partially_refunded: "warning",
};

export function TransactionStatusBadge({ transaction }: { transaction: TransactionDetail }) {
  const isRefund = transaction.transaction_type === "refund";
  const variant = isRefund ? "info" : (STATUS_VARIANT[transaction.status] ?? "muted");
  const label = isRefund ? "Struk refund" : (STATUS_LABEL[transaction.status] ?? transaction.status);
  return (
    <Badge variant={variant}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </Badge>
  );
}

export function receivableTotal(transaction: TransactionDetail): number {
  return addMoney(...transaction.payments.filter((p) => p.is_receivable).map((p) => p.amount));
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Panel({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border border-border bg-card", className)}>
      <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3", className)}>
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right tabular-nums">{children}</dd>
    </div>
  );
}

// Rincian pembayaran: per metode (ikon, kasbon, no. referensi) lalu total,
// uang diterima, dan kembalian.
export function PaymentsPanel({ transaction }: { transaction: TransactionDetail }) {
  const isRefund = transaction.transaction_type === "refund";
  const change = Number(transaction.change_due);
  return (
    <Panel title={isRefund ? "Pengembalian dana" : "Pembayaran"}>
      <ul className="flex flex-col gap-2 px-4 pt-3">
        {transaction.payments.map((p) => {
          const Icon = p.is_receivable
            ? NotebookPen
            : (CHANNEL_ICONS[p.payment_channel?.channel_type ?? ""] ?? Wallet);
          return (
            <li key={p.id} className="flex items-center gap-3">
              <span
                aria-hidden
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                  p.is_receivable ? "bg-warning/10 text-warning" : "bg-primary/10 text-primary",
                )}
              >
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-sm font-medium">
                  {p.is_receivable ? "Kasbon / Piutang" : p.channel_name_snapshot}
                </p>
                {(p.reference_number || p.is_receivable) && (
                  <p className="truncate text-xs text-muted-foreground">
                    {p.is_receivable ? "Belum dibayar pelanggan" : `Ref. ${p.reference_number}`}
                  </p>
                )}
              </div>
              <span className="shrink-0 text-sm font-semibold tabular-nums">
                {formatCurrency(String(p.amount).replace(/^-/, ""))}
              </span>
            </li>
          );
        })}
        {transaction.payments.length === 0 && <li className="text-sm text-muted-foreground">Tidak ada pembayaran.</li>}
      </ul>
      <dl className="mt-3 flex flex-col gap-1.5 border-t border-border bg-muted/30 px-4 py-3 text-sm">
        <Row label="Total">{formatCurrency(transaction.total)}</Row>
        {!isRefund && <Row label="Diterima">{formatCurrency(transaction.amount_paid)}</Row>}
        {change > 0 && (
          <Row label="Kembalian" className="font-semibold">
            <span className="text-success">{formatCurrency(change)}</span>
          </Row>
        )}
      </dl>
    </Panel>
  );
}

// Waktu, kasir, pelanggan, poin, jumlah barang, nomor lengkap.
export function DetailsPanel({ transaction }: { transaction: TransactionDetail }) {
  const items = formatQuantity(
    Math.abs(addMoney(...transaction.items.map((i) => i.quantity))),
  );
  const earned = (transaction.loyalty_point_entries ?? [])
    .filter((e) => e.entry_type === "earn")
    .reduce((n, e) => n + e.points, 0);
  const redeemed = (transaction.loyalty_point_entries ?? [])
    .filter((e) => e.entry_type === "redeem")
    .reduce((n, e) => n + Math.abs(e.points), 0);
  const customer = transaction.customer;

  return (
    <Panel title="Detail transaksi">
      <dl className="flex flex-col gap-2.5 px-4 py-3 text-sm">
        <Row label="Waktu">{formatDateTime(transaction.completed_at ?? transaction.created_at)}</Row>
        <Row label="Kasir">{transaction.cashier?.name ?? "—"}</Row>
        <Row label="Pelanggan">
          {customer ? (
            <Link href={`/customers/${customer.id}`} className="font-medium text-primary hover:underline">
              {customer.name}
            </Link>
          ) : (
            <span className="text-muted-foreground">Pelanggan umum</span>
          )}
        </Row>
        {customer?.phone && <Row label="No. HP">{customer.phone}</Row>}
        {(earned > 0 || redeemed > 0) && (
          <Row label="Poin">
            {[earned > 0 && `+${earned.toLocaleString("id-ID")} didapat`, redeemed > 0 && `−${redeemed.toLocaleString("id-ID")} ditukar`]
              .filter(Boolean)
              .join(" · ")}
          </Row>
        )}
        <Row label="Jumlah barang">{items}</Row>
        <Row label="No. transaksi">
          <span className="break-all font-mono text-xs">{transaction.transaction_number}</span>
        </Row>
      </dl>
    </Panel>
  );
}

export function PanelsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {Array.from({ length: 2 }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3">
            <Skeleton className="h-4 w-28" />
          </div>
          <div className="flex flex-col gap-3 px-4 py-4">
            {Array.from({ length: 4 }).map((__, j) => (
              <div key={j} className="flex justify-between gap-3">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-3.5 w-24" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
