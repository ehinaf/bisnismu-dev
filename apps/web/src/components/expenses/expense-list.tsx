import { Paperclip } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import type { RowMenuItem } from "@/components/ui/row-menu";
import { categoryName, expenseDay, expenseTitle } from "@/lib/expenses";
import { formatCurrency } from "@/lib/format";
import type { Expense } from "@/lib/types";

const date = (e: Expense, options: Intl.DateTimeFormatOptions) =>
  new Date(`${expenseDay(e)}T00:00:00`).toLocaleDateString("id-ID", options);

function CategoryTag({ expense }: { expense: Expense }) {
  return (
    <span className="inline-block max-w-[12rem] truncate rounded-full bg-muted px-2.5 py-0.5 align-middle text-xs font-medium text-muted-foreground">
      {categoryName(expense)}
    </span>
  );
}

function Marks({ expense }: { expense: Expense }) {
  return (
    <>
      {expense.has_receipt && (
        <span className="inline-flex shrink-0 text-muted-foreground">
          <Paperclip aria-hidden className="h-3.5 w-3.5" />
          <span className="sr-only">Ada foto nota</span>
        </span>
      )}
      {expense.is_commission && (
        <span className="shrink-0 rounded-md border border-border px-1.5 text-[11px] font-medium text-muted-foreground">
          Komisi
        </span>
      )}
      {expense.drawer && (
        <span className="shrink-0 rounded-md border border-border px-1.5 text-[11px] font-medium text-muted-foreground">
          Dari laci
        </span>
      )}
    </>
  );
}

const columns: Array<Column<Expense>> = [
  {
    key: "date",
    header: "Tanggal",
    className: "w-28 whitespace-nowrap",
    cell: (e) => (
      <span className="block leading-tight">
        <span className="block font-medium">{date(e, { day: "numeric", month: "short" })}</span>
        <span className="block text-xs text-muted-foreground">{date(e, { weekday: "long" })}</span>
      </span>
    ),
  },
  {
    // max-w-0 + w-full: kolom ini mengambil sisa lebar dan memotong teks panjang.
    key: "description",
    header: "Keterangan",
    className: "w-full max-w-0",
    cell: (e) => (
      <span className="flex items-center gap-2">
        <span className="truncate font-medium">
          {e.description || <span className="font-normal text-muted-foreground">Tanpa keterangan</span>}
        </span>
        <Marks expense={e} />
      </span>
    ),
  },
  {
    key: "category",
    header: "Kategori",
    className: "whitespace-nowrap",
    cell: (e) => <CategoryTag expense={e} />,
  },
  {
    key: "creator",
    header: "Dicatat oleh",
    from: "2xl",
    className: "whitespace-nowrap text-muted-foreground",
    cell: (e) => e.creator?.name ?? "—",
  },
  {
    key: "amount",
    header: "Jumlah",
    align: "right",
    className: "whitespace-nowrap font-semibold",
    cell: (e) => formatCurrency(e.amount),
  },
];

export function ExpenseList({
  expenses,
  footer,
  onEdit,
  onRepeat,
  onDelete,
}: {
  expenses: Expense[];
  footer: React.ReactNode;
  onEdit: (expense: Expense) => void;
  onRepeat: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
}) {
  const actions = (e: Expense): RowMenuItem[] => [
    { label: "Ubah", onSelect: () => onEdit(e) },
    ...(e.is_commission ? [] : [{ label: "Catat lagi", onSelect: () => onRepeat(e) }]),
    // Pembayaran komisi terikat pada catatan komisi: tidak bisa dihapus.
    ...(e.is_commission ? [] : [{ label: "Hapus", destructive: true, onSelect: () => onDelete(e) }]),
  ];

  return (
    <DataTable
      label="Daftar pengeluaran"
      columns={columns}
      rows={expenses}
      rowKey={(e) => e.id}
      rowLabel={(e) => `${expenseTitle(e)} ${formatCurrency(e.amount)}`}
      onRowClick={onEdit}
      actions={actions}
      footer={footer}
      mobile={(e) => (
        <span className="flex items-center gap-3">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{expenseTitle(e)}</span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="truncate">
                {date(e, { day: "numeric", month: "short" })} · {categoryName(e)}
              </span>
              <Marks expense={e} />
            </span>
          </span>
          <span className="shrink-0 text-sm font-semibold tabular-nums">{formatCurrency(e.amount)}</span>
        </span>
      )}
    />
  );
}
