"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, History, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, DataTableSkeleton, type Column } from "@/components/ui/data-table";
import { DATE_PRESETS, DateRangeFilter, rangeLabel, type DateRange } from "@/components/ui/date-range";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatQuantity, MOVEMENT_LABELS } from "@/lib/stock";
import { cn } from "@/lib/utils";
import type { StockHistoryPage, StockMovementType } from "@/lib/types";

type Movement = StockHistoryPage["rows"][number];

interface Filters {
  range: DateRange;
  type: StockMovementType | "";
  userId: string;
}

const PAGE_SIZE = 50;
const PRESETS = [
  DATE_PRESETS.today,
  DATE_PRESETS.yesterday,
  DATE_PRESETS.week,
  DATE_PRESETS.month,
  DATE_PRESETS.thisMonth,
];
const initialFilters = (): Filters => ({ range: DATE_PRESETS.week.range(), type: "", userId: "" });

const productName = (m: Movement) =>
  m.inventory.variant ? `${m.inventory.item.name} · ${m.inventory.variant.name}` : m.inventory.item.name;
const timeLabel = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function quantity(m: Movement) {
  const value = Number(m.quantity);
  const unit = m.inventory.item.unit?.symbol;
  return (
    <span
      className={cn("whitespace-nowrap font-semibold tabular-nums", value < 0 ? "text-destructive" : "text-success")}
    >
      {value > 0 ? "+" : "−"}
      {formatQuantity(Math.abs(value))}
      {unit && <span className="font-normal text-muted-foreground"> {unit}</span>}
    </span>
  );
}

/** Semua pergerakan stok outlet, disaring & dipaginasi di server. */
export function StockMovementsPanel({ outletId }: { outletId: string }) {
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<StockHistoryPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  // Pencarian dikirim setelah berhenti mengetik.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(query.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      outlet_id: outletId,
      from: filters.range.from,
      to: filters.range.to,
      page: String(page),
      page_size: String(PAGE_SIZE),
    });
    if (filters.type) params.set("type", filters.type);
    if (filters.userId) params.set("user_id", filters.userId);
    if (search) params.set("q", search);
    try {
      const result = await apiClient.get<StockHistoryPage>(`/inventory/movements/history?${params}`);
      if (request === latest.current) setData(result);
    } catch (err) {
      if (request !== latest.current) return;
      setData(null);
      setError(err instanceof ApiError ? err.message : "Gagal memuat riwayat stok.");
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [outletId, filters, page, search]);

  useEffect(() => {
    void load();
  }, [load]);

  function change(patch: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  }

  function reset() {
    setFilters(initialFilters());
    setQuery("");
    setSearch("");
    setPage(1);
  }

  const columns: Array<Column<Movement>> = [
    {
      key: "time",
      header: "Waktu",
      cell: (m) => <span className="whitespace-nowrap text-muted-foreground">{timeLabel(m.created_at)}</span>,
    },
    {
      key: "product",
      header: "Produk",
      cell: (m) => (
        <span className="block">
          <span className="block font-medium">{productName(m)}</span>
          {m.inventory.item.sku && <span className="block text-xs text-muted-foreground">{m.inventory.item.sku}</span>}
        </span>
      ),
    },
    { key: "type", header: "Jenis", cell: (m) => MOVEMENT_LABELS[m.movement_type] ?? m.movement_type },
    {
      key: "notes",
      header: "Keterangan",
      from: "lg",
      cell: (m) => <span className="line-clamp-2 text-muted-foreground">{m.notes || "—"}</span>,
    },
    {
      key: "actor",
      header: "Petugas",
      from: "xl",
      cell: (m) => <span className="text-muted-foreground">{m.creator?.name ?? "—"}</span>,
    },
    { key: "qty", header: "Jumlah", align: "right", cell: quantity },
  ];

  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const filtered = query.trim() !== "" || filters.type !== "" || filters.userId !== "";

  return (
    <div className="flex flex-col gap-4">
      <DateRangeFilter
        value={filters.range}
        onChange={(range) => change({ range })}
        presets={PRESETS}
        idPrefix="movement"
      />
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          label="Cari produk di riwayat"
          placeholder="Cari nama, varian, atau SKU…"
          className="w-full sm:w-auto sm:min-w-[16rem] sm:flex-1 xl:max-w-[26rem]"
        />
        <div className="grid w-full grid-cols-2 gap-2 sm:ml-auto sm:flex sm:w-auto">
          <Select
            aria-label="Jenis pergerakan"
            value={filters.type}
            onChange={(e) => change({ type: e.target.value as Filters["type"] })}
            className="h-10 rounded-xl sm:w-52"
          >
            <option value="">Semua jenis</option>
            {Object.entries(MOVEMENT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Petugas"
            value={filters.userId}
            onChange={(e) => change({ userId: e.target.value })}
            className="h-10 rounded-xl sm:w-52"
          >
            <option value="">Semua petugas</option>
            {data?.actors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {!data ? (
        loading && <DataTableSkeleton label="Memuat riwayat stok" />
      ) : data.rows.length === 0 ? (
        <EmptyState
          icon={filtered ? SearchX : History}
          title={filtered ? "Tidak ada pergerakan yang cocok" : "Belum ada pergerakan stok"}
          description={`Periode ${rangeLabel(filters.range)}. Ubah tanggal atau filter.`}
          action={
            <Button size="sm" variant="outline" onClick={reset}>
              Reset filter
            </Button>
          }
        />
      ) : (
        <div aria-busy={loading} className={cn("transition-opacity", loading && "opacity-60")}>
          <DataTable
            label="Riwayat stok"
            columns={columns}
            rows={data.rows}
            rowKey={(m) => m.id}
            rowLabel={productName}
            mobile={(m) => (
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{productName(m)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {MOVEMENT_LABELS[m.movement_type] ?? m.movement_type}
                    {m.notes && ` · ${m.notes}`}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {timeLabel(m.created_at)}
                    {m.creator && ` · ${m.creator.name}`}
                  </span>
                </span>
                <span className="shrink-0 text-sm">{quantity(m)}</span>
              </span>
            )}
            footer={
              <>
                <span className="tabular-nums">
                  {(data.page - 1) * data.page_size + 1}–{(data.page - 1) * data.page_size + data.rows.length} dari{" "}
                  {data.total.toLocaleString("id-ID")} pergerakan
                </span>
                {pages > 1 && (
                  <span className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-lg"
                      disabled={loading || page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                    >
                      <ChevronLeft aria-hidden className="h-4 w-4" /> Sebelumnya
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-lg"
                      disabled={loading || page >= pages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Berikutnya <ChevronRight aria-hidden className="h-4 w-4" />
                    </Button>
                  </span>
                )}
              </>
            }
          />
        </div>
      )}
    </div>
  );
}
