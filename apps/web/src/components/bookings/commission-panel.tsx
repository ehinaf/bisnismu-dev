"use client";

import { Percent, Wallet } from "lucide-react";
import { AvatarBlock } from "@/components/ui/avatar-block";
import { Button } from "@/components/ui/button";
import { DataTable, ResultCount, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCard } from "@/components/ui/stat-card";
import { formatCurrency } from "@/lib/format";
import { addMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { CommissionEntry, CommissionSummaryRow } from "@/lib/types";

const itemName = (e: CommissionEntry) => e.transaction_item.item?.name ?? "Item dihapus";
const dateOf = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
const amountClass = (value: string) => cn("font-semibold", Number(value) < 0 && "text-destructive");

export function CommissionPanel({
  summaries,
  entries,
  busy,
  onPay,
}: {
  summaries: CommissionSummaryRow[];
  entries: CommissionEntry[];
  busy: boolean;
  onPay: (row: CommissionSummaryRow) => void;
}) {
  if (summaries.length === 0) {
    return (
      <EmptyState
        icon={Percent}
        title="Belum ada komisi"
        description="Komisi tercatat setelah transaksi layanan selesai dibayar."
      />
    );
  }

  const owed = summaries.filter((r) => Number(r.payable) > 0);
  const columns: Array<Column<CommissionEntry>> = [
    {
      key: "staff",
      header: "Staf",
      cell: (e) => <span className="font-medium">{e.user.name}</span>,
    },
    { key: "item", header: "Layanan / produk", cell: itemName },
    {
      key: "transaction",
      header: "Transaksi",
      from: "lg",
      cell: (e) => <span className="text-muted-foreground">{e.transaction_item.transaction.transaction_number}</span>,
    },
    { key: "date", header: "Tanggal", cell: (e) => <span className="text-muted-foreground">{dateOf(e.created_at)}</span> },
    {
      key: "amount",
      header: "Komisi",
      align: "right",
      cell: (e) => <span className={amountClass(e.amount)}>{formatCurrency(e.amount)}</span>,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          label="Belum dibayar"
          value={formatCurrency(addMoney(...owed.map((r) => r.payable)))}
          hint={owed.length ? `Untuk ${owed.length} staf` : "Semua sudah dibayar"}
        />
        <StatCard label="Sudah dibayar" value={formatCurrency(addMoney(...summaries.map((r) => r.paid)))} />
        <StatCard label="Total komisi bersih" value={formatCurrency(addMoney(...summaries.map((r) => r.balance)))} />
      </div>

      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-3">
        {summaries.map((row) => {
          const payable = Number(row.payable);
          return (
            <li key={row.user_id} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center gap-3">
                <AvatarBlock name={row.name} seed={row.user_id} round />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{row.name}</p>
                  <p className="text-xs text-muted-foreground">
                    Bersih {formatCurrency(row.balance)} · dibayar {formatCurrency(row.paid)}
                  </p>
                </div>
              </div>
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{payable < 0 ? "Potongan" : "Terutang"}</p>
                  <p className={cn("truncate text-xl font-semibold tabular-nums", payable < 0 && "text-destructive")}>
                    {formatCurrency(Math.abs(payable))}
                  </p>
                </div>
                {payable > 0 && (
                  <Button size="sm" className="shrink-0 rounded-lg" disabled={busy} onClick={() => onPay(row)}>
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

      {entries.length > 0 && (
        <DataTable
          label="Komisi belum dibayar"
          columns={columns}
          rows={entries}
          rowKey={(e) => e.id}
          rowLabel={(e) => `${e.user.name} ${itemName(e)}`}
          mobile={(e) => (
            <span className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {e.user.name} · {itemName(e)}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {dateOf(e.created_at)} · {e.transaction_item.transaction.transaction_number}
                </span>
              </span>
              <span className={cn("shrink-0 tabular-nums", amountClass(e.amount))}>{formatCurrency(e.amount)}</span>
            </span>
          )}
          footer={<ResultCount shown={entries.length} total={entries.length} noun="catatan belum dibayar" />}
        />
      )}
    </div>
  );
}
