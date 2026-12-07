"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Plus, SearchX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, DataTableSkeleton, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { apiClient, ApiError } from "@/lib/api-client";
import type { AuthUser } from "@/lib/auth";
import { formatCurrency } from "@/lib/format";
import { MANAGEMENT_ROLES, useRoleGuard } from "@/lib/hooks/use-management-guard";
import { invoiceBadge, invoiceDate } from "@/lib/invoices";
import { cn } from "@/lib/utils";
import type { InvoiceListFilter, InvoiceListRow, InvoicePage } from "@/lib/types";

const ROLES: ReadonlyArray<AuthUser["role"]> = [...MANAGEMENT_ROLES, "cashier"];
const PAGE_SIZE = 30;

type Filter = "all" | InvoiceListFilter;

export default function InvoicesPage() {
  const router = useRouter();
  const role = useRoleGuard(ROLES);
  const [data, setData] = useState<InvoicePage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  // Tautan dari Bantuan / Dashboard: ?status=unpaid|overdue|paid|cancelled
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("status");
    if (wanted === "unpaid" || wanted === "overdue" || wanted === "paid" || wanted === "cancelled") setFilter(wanted);
  }, []);

  const load = useCallback(async () => {
    setError(null);
    const params = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) });
    if (filter !== "all") params.set("status", filter);
    if (query.trim()) params.set("search", query.trim());
    try {
      setData(await apiClient.get<InvoicePage>(`/invoices?${params}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat faktur.");
    }
  }, [filter, query, page]);

  useEffect(() => {
    if (!role) return;
    const timer = setTimeout(() => void load(), query ? 250 : 0);
    return () => clearTimeout(timer);
  }, [role, load, query]);

  const columns: Array<Column<InvoiceListRow>> = [
    {
      key: "number",
      header: "Faktur",
      cell: (r) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{r.bill_to_name}</span>
          <span className="block truncate text-xs text-muted-foreground">{r.invoice_number}</span>
        </span>
      ),
    },
    { key: "date", header: "Tanggal", cell: (r) => invoiceDate(r.issue_date, "short") },
    {
      key: "due",
      header: "Jatuh tempo",
      from: "lg",
      cell: (r) =>
        r.due_date ? (
          <span className={cn(r.is_overdue && "font-medium text-destructive")}>{invoiceDate(r.due_date, "short")}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    { key: "count", header: "Transaksi", align: "right", from: "xl", cell: (r) => r.transaction_count },
    { key: "status", header: "Status", cell: (r) => <StatusBadge row={r} /> },
    { key: "total", header: "Total", align: "right", cell: (r) => <span className="font-semibold">{formatCurrency(r.total)}</span> },
    {
      key: "due_amount",
      header: "Sisa tagihan",
      align: "right",
      cell: (r) =>
        Number(r.amount_due) > 0 ? formatCurrency(r.amount_due) : <span className="text-muted-foreground">—</span>,
    },
  ];

  if (!role) return null;
  const counts = data?.counts;
  const filtered = filter !== "all" || query.trim() !== "";
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <Page width="full">
      <PageHeader
        title="Faktur"
        description="Invoice A4 untuk pelanggan — satu transaksi atau gabungan beberapa transaksi"
        action={
          <Button onClick={() => router.push("/invoices/new")}>
            <Plus className="h-4 w-4" /> Faktur Baru
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {!data ? (
        !error && <DataTableSkeleton label="Memuat faktur" />
      ) : counts && counts.all === 0 ? (
        <EmptyState
          icon={FileText}
          title="Belum ada faktur"
          description="Buat faktur dari transaksi yang sudah selesai — buka transaksinya lalu pilih Faktur, atau gabungkan beberapa transaksi di sini."
          action={
            <Button size="sm" onClick={() => router.push("/invoices/new")}>
              <Plus className="h-4 w-4" /> Faktur Baru
            </Button>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <SearchInput
              value={query}
              onChange={(value) => {
                setQuery(value);
                setPage(1);
              }}
              label="Cari faktur"
              placeholder="Cari nomor faktur atau nama penerima…"
              className="w-full sm:w-auto sm:min-w-[16rem] sm:flex-1 xl:max-w-[26rem]"
            />
            <FilterChips
              className="w-full"
              label="Filter status faktur"
              value={filter}
              onChange={(value) => {
                setFilter(value);
                setPage(1);
              }}
              options={[
                { value: "all", label: "Semua", count: counts?.all },
                { value: "unpaid", label: "Belum lunas", count: counts?.unpaid },
                { value: "overdue", label: "Lewat tempo", count: counts?.overdue },
                { value: "paid", label: "Lunas", count: counts?.paid },
                { value: "cancelled", label: "Dibatalkan", count: counts?.cancelled },
              ]}
            />
          </div>

          {data.rows.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Tidak ada faktur yang cocok"
              description="Ubah kata kunci atau filter."
              action={
                filtered && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQuery("");
                      setFilter("all");
                      setPage(1);
                    }}
                  >
                    Reset filter
                  </Button>
                )
              }
            />
          ) : (
            <DataTable
              label="Daftar faktur"
              columns={columns}
              rows={data.rows}
              rowKey={(r) => r.id}
              rowLabel={(r) => r.invoice_number}
              onRowClick={(r) => router.push(`/invoices/${r.id}`)}
              mobile={(r) => (
                <span className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{r.bill_to_name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {r.invoice_number} · {invoiceDate(r.issue_date, "short")}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-sm font-semibold tabular-nums">{formatCurrency(r.total)}</span>
                    <StatusBadge row={r} />
                  </span>
                </span>
              )}
              footer={
                <>
                  <span>{data.total} faktur</span>
                  {pages > 1 && (
                    <span className="flex items-center gap-2">
                      <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                        Sebelumnya
                      </Button>
                      <span>
                        {page} / {pages}
                      </span>
                      <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                        Berikutnya
                      </Button>
                    </span>
                  )}
                </>
              }
            />
          )}
        </>
      )}
    </Page>
  );
}

function StatusBadge({ row }: { row: InvoiceListRow }) {
  const badge = invoiceBadge(row);
  return <Badge variant={badge.variant}>{badge.label}</Badge>;
}
