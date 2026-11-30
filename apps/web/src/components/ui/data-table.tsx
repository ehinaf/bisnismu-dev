import { cn } from "@/lib/utils";
import { RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import { Skeleton, SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  align?: "right";
  /** Kolom baru muncul mulai lebar ini (tabel sendiri mulai md). */
  from?: "lg" | "xl" | "2xl";
  className?: string;
}

const FROM = { lg: "hidden lg:table-cell", xl: "hidden xl:table-cell", "2xl": "hidden 2xl:table-cell" } as const;

/** Kartu pembungkus daftar — dipakai tabel maupun daftar khusus halaman. */
export function ListCard({
  label,
  footer,
  className,
  children,
}: {
  label: string;
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={label} className={cn("rounded-2xl border border-border bg-card", className)}>
      {children}
      {footer && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-b-2xl border-t border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
          {footer}
        </div>
      )}
    </section>
  );
}

/** "12 dari 40 produk · Reset filter" untuk footer daftar. */
export function ResultCount({
  shown,
  total,
  noun,
  onReset,
}: {
  shown: number;
  total: number;
  noun: string;
  onReset?: () => void;
}) {
  return (
    <span>
      {onReset ? `${shown} dari ${total} ${noun}` : `${total} ${noun}`}
      {onReset && (
        <button type="button" onClick={onReset} className="ml-2 font-medium text-primary hover:underline">
          Reset filter
        </button>
      )}
    </span>
  );
}

// Tabel standar halaman daftar (pola Stripe): klik baris = aksi utama, aksi
// lain di menu ⋯. Di bawah md berubah jadi daftar ringkas (`mobile`).
// Isi sel kolom pertama harus elemen inline (span) karena dibungkus tombol.
export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  rowLabel,
  onRowClick,
  actions,
  mobile,
  footer,
  selection,
}: {
  label: string;
  columns: Array<Column<T>>;
  rows: T[];
  rowKey: (row: T) => string;
  /** Nama baris untuk pembaca layar pada tombol ⋯. */
  rowLabel: (row: T) => string;
  onRowClick?: (row: T) => void;
  actions?: (row: T) => RowMenuItem[];
  mobile: (row: T) => React.ReactNode;
  footer?: React.ReactNode;
  /** Ada = tiap baris punya kotak pilih; kotak di header memilih semua baris yang tampil. */
  selection?: { selected: ReadonlySet<string>; onChange: (selected: Set<string>) => void };
}) {
  const keys = rows.map(rowKey);
  const selectedShown = selection ? keys.filter((k) => selection.selected.has(k)).length : 0;

  function toggle(rowKeys: string[], on: boolean) {
    if (!selection) return;
    const next = new Set(selection.selected);
    for (const key of rowKeys) {
      if (on) next.add(key);
      else next.delete(key);
    }
    selection.onChange(next);
  }

  const selectAll = (
    <SelectBox
      label="Pilih semua yang tampil"
      checked={rows.length > 0 && selectedShown === rows.length}
      indeterminate={selectedShown > 0 && selectedShown < rows.length}
      onChange={(on) => toggle(keys, on)}
    />
  );
  const selectRow = (row: T) =>
    selection && (
      <SelectBox
        label={`Pilih ${rowLabel(row)}`}
        checked={selection.selected.has(rowKey(row))}
        onChange={(on) => toggle([rowKey(row)], on)}
      />
    );

  return (
    <ListCard label={label} footer={footer}>
      <table className="hidden w-full text-sm md:table">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            {selection && (
              <th scope="col" className="w-10 rounded-tl-2xl bg-muted/30 py-1 pl-2">
                {selectAll}
              </th>
            )}
            {columns.map((c, i) => (
              <th
                key={c.key}
                scope="col"
                className={cn(
                  "bg-muted/30 px-4 py-2.5 font-medium",
                  i === 0 && !selection && "rounded-tl-2xl",
                  !actions && i === columns.length - 1 && "rounded-tr-2xl",
                  c.align === "right" && "text-right",
                  c.from && FROM[c.from],
                )}
              >
                {c.header}
              </th>
            ))}
            {actions && (
              <th scope="col" className="w-14 rounded-tr-2xl bg-muted/30 px-2 py-2.5">
                <span className="sr-only">Aksi</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(
                "border-b border-border transition-colors last:border-0",
                onRowClick && "cursor-pointer hover:bg-muted/40",
              )}
            >
              {selection && (
                // Klik di sel ini tidak boleh membuka aksi baris.
                <td className="py-1 pl-2" onClick={(e) => e.stopPropagation()}>
                  {selectRow(row)}
                </td>
              )}
              {columns.map((c, i) => (
                <td
                  key={c.key}
                  className={cn(
                    "px-4 py-3 align-middle",
                    c.align === "right" && "text-right tabular-nums",
                    c.from && FROM[c.from],
                    c.className,
                  )}
                >
                  {i === 0 && onRowClick ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRowClick(row);
                      }}
                      className="block w-full rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {c.cell(row)}
                    </button>
                  ) : (
                    c.cell(row)
                  )}
                </td>
              ))}
              {actions && (
                <td className="px-2 py-2">
                  <RowMenu label={`Aksi ${rowLabel(row)}`} items={actions(row)} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {selection && (
        <div className="flex items-center gap-1 border-b border-border bg-muted/30 pl-2 text-xs text-muted-foreground md:hidden">
          {selectAll}
          <span aria-hidden>Pilih semua yang tampil</span>
        </div>
      )}
      <ul className="divide-y divide-border md:hidden">
        {rows.map((row) => (
          <li
            key={rowKey(row)}
            className={cn("flex items-center gap-2", selection ? "pl-2" : "pl-4", actions ? "pr-2" : "pr-4")}
          >
            {selectRow(row)}
            {onRowClick ? (
              <button type="button" onClick={() => onRowClick(row)} className="min-w-0 flex-1 py-3 text-left">
                {mobile(row)}
              </button>
            ) : (
              <div className="min-w-0 flex-1 py-3">{mobile(row)}</div>
            )}
            {actions && <RowMenu label={`Aksi ${rowLabel(row)}`} items={actions(row)} />}
          </li>
        ))}
      </ul>
    </ListCard>
  );
}

/** Kotak centang dengan area sentuh 40px. */
function SelectBox({
  label,
  checked,
  indeterminate = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center">
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        ref={(el) => {
          if (el) el.indeterminate = indeterminate;
        }}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 cursor-pointer accent-[hsl(var(--primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </label>
  );
}

/** Placeholder dengan bentuk yang sama: header kolom + baris avatar + teks. */
export function DataTableSkeleton({ label, rows = 7 }: { label: string; rows?: number }) {
  const widths = ["w-40", "w-32", "w-48", "w-28", "w-36", "w-32", "w-44"];
  return (
    <SkeletonRegion label={label} className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="hidden border-b border-border bg-muted/30 px-4 py-3 md:flex md:justify-between">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-3 w-24" />
      </div>
      <div className="hidden divide-y divide-border md:block">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <Skeleton className="h-10 w-10 rounded-xl" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className={cn("h-3.5", widths[i % widths.length])} />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="ml-10 h-3.5 w-20" />
          </div>
        ))}
      </div>
      <SkeletonRows rows={5} leading className="md:hidden" />
    </SkeletonRegion>
  );
}
