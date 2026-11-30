"use client";

import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/ui/data-table";
import { deductionReason, paidAtLabel, serviceName } from "@/lib/commissions";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CommissionEntry, CommissionPaymentRecord } from "@/lib/types";

const dateOf = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
const amountClass = (value: string) => cn("font-semibold", Number(value) < 0 && "text-destructive");

const PaidBadge = ({ paid }: { paid: boolean }) => (
  <Badge variant={paid ? "success" : "warning"}>{paid ? "Dibayar" : "Belum dibayar"}</Badge>
);

function Service({ entry }: { entry: CommissionEntry }) {
  const reason = deductionReason(entry);
  return (
    <span className="block leading-tight">
      <span className="block">{serviceName(entry)}</span>
      {reason && <span className="block text-xs text-destructive">{reason}</span>}
    </span>
  );
}

const entryColumns: Array<Column<CommissionEntry>> = [
  { key: "staff", header: "Staf", cell: (e) => <span className="font-medium">{e.user.name}</span> },
  { key: "service", header: "Layanan / produk", cell: (e) => <Service entry={e} /> },
  {
    key: "transaction",
    header: "Transaksi",
    from: "xl",
    className: "whitespace-nowrap",
    cell: (e) => <span className="text-primary">{e.transaction_item.transaction.transaction_number}</span>,
  },
  {
    key: "date",
    header: "Tanggal",
    className: "whitespace-nowrap text-muted-foreground",
    cell: (e) => dateOf(e.created_at),
  },
  {
    key: "base",
    header: "Nilai layanan",
    align: "right",
    from: "2xl",
    className: "whitespace-nowrap text-muted-foreground",
    cell: (e) => (Number(e.amount) < 0 ? "—" : formatCurrency(e.transaction_item.subtotal)),
  },
  { key: "status", header: "Status", from: "lg", cell: (e) => <PaidBadge paid={e.is_paid} /> },
  {
    key: "amount",
    header: "Komisi",
    align: "right",
    className: "whitespace-nowrap",
    cell: (e) => <span className={amountClass(e.amount)}>{formatCurrency(e.amount)}</span>,
  },
];

/** Klik baris membuka struk transaksinya. */
export function CommissionEntries({ entries, footer }: { entries: CommissionEntry[]; footer: React.ReactNode }) {
  const router = useRouter();
  return (
    <DataTable
      label="Rincian komisi per pekerjaan"
      columns={entryColumns}
      rows={entries}
      rowKey={(e) => e.id}
      rowLabel={(e) => `${e.user.name} ${serviceName(e)}`}
      onRowClick={(e) => router.push(`/receipt/${e.transaction_item.transaction.id}`)}
      mobile={(e) => (
        <span className="flex items-center justify-between gap-3 text-sm">
          <span className="min-w-0">
            <span className="block truncate font-medium">
              {e.user.name} · {serviceName(e)}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {dateOf(e.created_at)} · {e.transaction_item.transaction.transaction_number}
            </span>
            <span className={cn("block text-xs", Number(e.amount) < 0 ? "text-destructive" : "text-muted-foreground")}>
              {deductionReason(e) ?? (e.is_paid ? "Dibayar" : "Belum dibayar")}
            </span>
          </span>
          <span className={cn("shrink-0 tabular-nums", amountClass(e.amount))}>{formatCurrency(e.amount)}</span>
        </span>
      )}
      footer={footer}
    />
  );
}

const detail = (p: CommissionPaymentRecord) =>
  `${p.jobs} pekerjaan${Number(p.deductions) > 0 ? ` · potongan ${formatCurrency(p.deductions)}` : ""}`;

const paymentColumns: Array<Column<CommissionPaymentRecord>> = [
  {
    key: "date",
    header: "Dibayar",
    className: "whitespace-nowrap",
    cell: (p) => <span className="font-medium">{paidAtLabel(p.paid_at)}</span>,
  },
  { key: "staff", header: "Staf", cell: (p) => p.name },
  { key: "detail", header: "Rincian", from: "lg", className: "text-muted-foreground", cell: detail },
  {
    key: "recorded",
    header: "Pencatatan",
    from: "xl",
    className: "whitespace-nowrap text-muted-foreground",
    cell: (p) =>
      p.expense ? `Pengeluaran${p.expense.from_drawer ? " · dari laci" : ""}` : "Tidak di Pengeluaran",
  },
  {
    key: "amount",
    header: "Jumlah",
    align: "right",
    className: "whitespace-nowrap",
    cell: (p) => <span className="font-semibold">{formatCurrency(p.amount)}</span>,
  },
];

/** Klik baris membuka slipnya. */
export function CommissionPayments({
  payments,
  onOpen,
  footer,
}: {
  payments: CommissionPaymentRecord[];
  onOpen: (payment: CommissionPaymentRecord) => void;
  footer: React.ReactNode;
}) {
  return (
    <DataTable
      label="Riwayat pembayaran komisi"
      columns={paymentColumns}
      rows={payments}
      rowKey={(p) => `${p.user_id}-${p.paid_at}`}
      rowLabel={(p) => `${p.name} ${formatCurrency(p.amount)}`}
      onRowClick={onOpen}
      mobile={(p) => (
        <span className="flex items-center justify-between gap-3 text-sm">
          <span className="min-w-0">
            <span className="block truncate font-medium">{p.name}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {paidAtLabel(p.paid_at)} · {p.jobs} pekerjaan
            </span>
          </span>
          <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(p.amount)}</span>
        </span>
      )}
      footer={footer}
    />
  );
}
