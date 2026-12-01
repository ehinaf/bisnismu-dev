"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Boxes, CheckCircle2, ListChecks, Plus, RefreshCw, SearchX, Truck } from "lucide-react";
import type { StockMode } from "@/components/stock/adjust-fields";
import { StockAdjustDialog } from "@/components/stock/stock-adjust-dialog";
import { StockHistoryModal } from "@/components/stock/stock-history-modal";
import { StockMovementsPanel } from "@/components/stock/stock-movements-panel";
import { AvatarBlock } from "@/components/ui/avatar-block";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { DataTable, DataTableSkeleton, ResultCount, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { Tabs } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { apiClient, ApiError } from "@/lib/api-client";
import { useLowStockCount } from "@/lib/hooks/use-low-stock-count";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { formatQuantity, stockStatus, STOCK_STATUS } from "@/lib/stock";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { cn } from "@/lib/utils";
import type { InventoryRow } from "@/lib/types";

/** Batas barang yang dibawa ke penyesuaian massal / pembelian (sama dengan batas server). */
const MAX_SELECTION = 200;

type Filter = "all" | "restock" | "low" | "out" | "ok";
type Sort = "name" | "qty_asc" | "qty_desc" | "updated";

function matches(row: InventoryRow, filter: Filter) {
  const status = stockStatus(row);
  if (filter === "restock") return status !== "ok";
  if (filter === "low") return status === "low";
  if (filter === "out") return status === "out";
  if (filter === "ok") return status === "ok";
  return true;
}

const rowName = (r: InventoryRow) => (r.variant_name ? `${r.item_name} · ${r.variant_name}` : r.item_name);
const updatedLabel = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function StockPage() {
  const ready = useManagementGuard();
  const outlet = useActiveOutlet();
  const { refresh: refreshLowStock } = useLowStockCount();
  const [tab, setTab] = useState("stock");
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // Tautan dari Dashboard: ?status=low|out
  useEffect(() => {
    const status = new URLSearchParams(window.location.search).get("status");
    if (status === "low" || status === "out") setFilter(status);
  }, []);
  const [sort, setSort] = useState<Sort>("name");
  const [selected, setSelected] = useState<InventoryRow | null>(null);
  // Urutan daftar saat dialog dibuka — dibekukan supaya "Simpan & lanjut" tidak
  // melompat ketika baris yang baru disimpan pindah posisi atau keluar dari filter.
  const [queue, setQueue] = useState<string[]>([]);
  /** id baris yang dicentang untuk aksi massal. */
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [startMode, setStartMode] = useState<StockMode>();
  const [historyRow, setHistoryRow] = useState<InventoryRow | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!outlet) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        setRows(await apiClient.get<InventoryRow[]>(`/inventory?outlet_id=${outlet.id}`));
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Gagal memuat stok.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [outlet],
  );

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  // Id baris stok berbeda per outlet.
  useEffect(() => setChecked(new Set()), [outlet?.id]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      restock: rows.filter((r) => matches(r, "restock")).length,
      low: rows.filter((r) => matches(r, "low")).length,
      out: rows.filter((r) => matches(r, "out")).length,
      ok: rows.filter((r) => matches(r, "ok")).length,
    }),
    [rows],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = rows.filter(
      (r) =>
        matches(r, filter) && (!q || [r.item_name, r.variant_name, r.sku].some((v) => v?.toLowerCase().includes(q))),
    );
    if (sort === "name") return filtered;
    if (sort === "updated") return [...filtered].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    const direction = sort === "qty_asc" ? 1 : -1;
    return [...filtered].sort((a, b) => direction * (Number(a.quantity_on_hand) - Number(b.quantity_on_hand)));
  }, [rows, query, filter, sort]);

  // Pilihan bertahan walau filter diganti; yang dihitung hanya baris yang masih ada.
  const checkedRows = rows.filter((r) => checked.has(r.id));
  const checkedParam = checkedRows
    .slice(0, MAX_SELECTION)
    .map((r) => r.id)
    .join(",");
  const restockFilter = filter === "restock" || filter === "low" || filter === "out";

  const filtered = query.trim() !== "" || filter !== "all";
  function resetFilters() {
    setQuery("");
    setFilter("all");
  }

  function openAdjust(row: InventoryRow, mode?: StockMode) {
    setQueue(visible.map((r) => r.id));
    setStartMode(mode);
    setSelected(row);
  }

  // Klik kartu yang sedang aktif mengembalikan daftar ke "Semua". "Semua" adalah
  // keadaan biasa, jadi kartunya tidak disorot.
  const cardFilter = (value: Filter) => ({
    active: value !== "all" && filter === value,
    onClick: () => setFilter(filter === value ? "all" : value),
  });

  const nextRow = selected
    ? (queue
        .slice(queue.indexOf(selected.id) + 1)
        .map((id) => rows.find((r) => r.id === id))
        .find(Boolean) ?? null)
    : null;

  function reloadStock() {
    void load(true);
    void refreshLowStock();
  }

  const identity = (r: InventoryRow) => (
    <span className="flex min-w-0 items-center gap-3">
      <AvatarBlock name={r.item_name} seed={r.item_id} />
      <span className="min-w-0">
        <span className="block font-medium">
          {r.item_name}
          {r.variant_name && <span className="font-normal text-muted-foreground"> · {r.variant_name}</span>}
        </span>
        <span className="block truncate text-xs text-muted-foreground">{r.sku || "Tanpa SKU"}</span>
      </span>
    </span>
  );

  const quantity = (r: InventoryRow) => {
    const state = stockStatus(r);
    return (
      <span
        className={cn(
          "text-base font-semibold tabular-nums",
          state === "out" && "text-destructive",
          state === "low" && "text-warning",
        )}
      >
        {formatQuantity(r.quantity_on_hand)}
        {r.unit_symbol && <span className="text-sm font-normal text-muted-foreground"> {r.unit_symbol}</span>}
      </span>
    );
  };

  // Hanya yang perlu perhatian diberi badge berwarna; stok aman cukup teks tenang.
  const statusMark = (r: InventoryRow) => {
    const state = stockStatus(r);
    if (state === "ok") return <span className="text-muted-foreground">Aman</span>;
    return (
      <Badge variant={STOCK_STATUS[state].variant}>
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
        {STOCK_STATUS[state].label}
      </Badge>
    );
  };

  const columns: Array<Column<InventoryRow>> = [
    { key: "name", header: "Produk", cell: identity },
    { key: "status", header: "Status", cell: statusMark },
    {
      key: "reorder",
      header: "Batas minimum",
      align: "right",
      from: "lg",
      cell: (r) => (
        <span className="text-muted-foreground">
          {formatQuantity(r.reorder_level)}
          {r.unit_symbol ? ` ${r.unit_symbol}` : ""}
        </span>
      ),
    },
    {
      key: "updated",
      header: "Terakhir berubah",
      from: "xl",
      cell: (r) => <span className="text-muted-foreground">{updatedLabel(r.updated_at)}</span>,
    },
    { key: "qty", header: "Stok", align: "right", cell: quantity },
    {
      key: "action",
      header: "",
      align: "right",
      className: "w-32",
      cell: (r) => (
        <Button
          size="sm"
          variant="outline"
          className="rounded-lg"
          aria-label={`Barang masuk ${rowName(r)}`}
          onClick={(e) => {
            e.stopPropagation();
            openAdjust(r, "in");
          }}
        >
          <Plus aria-hidden className="h-4 w-4" /> Masuk
        </Button>
      ),
    },
  ];

  if (!ready) return null;

  return (
    <Page width="full">
      <PageHeader
        title="Stok"
        description={`${outlet ? `${outlet.name} — ` : ""}isi stok awal, catat barang masuk, dan koreksi hasil hitung`}
        action={
          <>
            <Link href="/stock/bulk" className={buttonVariants({ variant: "outline" })}>
              <ListChecks className="h-4 w-4" /> Sesuaikan massal
            </Link>
            <Link href="/stock/transfers" className={buttonVariants({ variant: "outline" })}>
              <ArrowLeftRight className="h-4 w-4" /> Transfer & opname
            </Link>
            <Link href="/purchases" className={buttonVariants()}>
              <Truck className="h-4 w-4" /> Pembelian
            </Link>
          </>
        }
      />

      <Tabs
        items={[
          { value: "stock", label: "Stok" },
          { value: "history", label: "Riwayat" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "history" ? (
        outlet && <StockMovementsPanel key={outlet.id} outletId={outlet.id} />
      ) : (
        <>
          {error && <ErrorBanner message={error} onRetry={() => void load()} />}

          {loading ? (
            <>
              <SkeletonStatCards count={4} className="lg:grid-cols-4" />
              <DataTableSkeleton label="Memuat stok" />
            </>
          ) : rows.length === 0 ? (
            !error && (
              <EmptyState
                icon={Boxes}
                title="Belum ada produk yang melacak stok"
                description="Tambahkan produk di menu Produk dengan pilihan lacak stok aktif."
                action={
                  <Link href="/catalog" className={cn(buttonVariants({ size: "sm" }), "rounded-lg")}>
                    Buka Produk
                  </Link>
                }
              />
            )
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard
                  label="Dilacak"
                  value={String(counts.all)}
                  hint="Produk & varian di outlet ini"
                  {...cardFilter("all")}
                />
                <StatCard
                  label="Stok aman"
                  value={String(counts.ok)}
                  hint="Di atas batas minimum"
                  {...cardFilter("ok")}
                />
                <StatCard
                  label="Menipis"
                  value={String(counts.low)}
                  hint={counts.low ? "Sudah menyentuh batas minimum" : "Tidak ada"}
                  {...cardFilter("low")}
                />
                <StatCard
                  {...cardFilter("out")}
                  label="Habis"
                  value={String(counts.out)}
                  hint={counts.out ? "Tidak bisa dijual di kasir" : "Tidak ada"}
                  accent={counts.out ? "negative" : undefined}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <SearchInput
                  value={query}
                  onChange={setQuery}
                  label="Cari produk"
                  placeholder="Cari nama, varian, atau SKU…"
                  className="w-full sm:w-auto sm:min-w-[16rem] sm:flex-1 xl:max-w-[26rem]"
                />
                <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
                  <Select
                    aria-label="Urutkan"
                    value={sort}
                    onChange={(e) => setSort(e.target.value as Sort)}
                    className="h-10 rounded-xl sm:w-52"
                  >
                    <option value="name">Nama A–Z</option>
                    <option value="qty_asc">Stok paling sedikit</option>
                    <option value="qty_desc">Stok paling banyak</option>
                    <option value="updated">Baru berubah</option>
                  </Select>
                  <Tooltip content="Muat ulang stok">
                    <Button
                      variant="outline"
                      size="icon"
                      className="shrink-0 rounded-xl"
                      aria-label="Muat ulang stok"
                      disabled={refreshing}
                      onClick={reloadStock}
                    >
                      <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
                    </Button>
                  </Tooltip>
                </div>
                <FilterChips
                  className="w-full"
                  label="Filter stok"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: "all", label: "Semua", count: counts.all },
                    { value: "restock", label: "Perlu restok", count: counts.restock },
                    { value: "low", label: "Menipis", count: counts.low },
                    { value: "out", label: "Habis", count: counts.out },
                    { value: "ok", label: "Aman", count: counts.ok },
                  ]}
                />
              </div>

              {restockFilter && visible.length > 0 && checkedRows.length === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
                  <p className="text-muted-foreground">
                    Centang barang yang mau dibeli, atau buat pembelian untuk semua yang tampil.
                  </p>
                  <Link
                    href={`/purchases/new?restock=${visible
                      .slice(0, MAX_SELECTION)
                      .map((r) => r.id)
                      .join(",")}`}
                    className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-lg")}
                  >
                    <Truck className="h-4 w-4" /> Buat pembelian ({Math.min(visible.length, MAX_SELECTION)})
                  </Link>
                </div>
              )}

              {visible.length === 0 ? (
                <EmptyState
                  icon={!query && filter !== "all" && filter !== "ok" ? CheckCircle2 : SearchX}
                  title={!query && filter === "restock" ? "Semua stok aman" : "Tidak ada stok yang cocok"}
                  description={
                    !query && filter === "restock"
                      ? "Tidak ada produk yang menipis atau habis."
                      : "Ubah kata kunci atau filter."
                  }
                  action={
                    <Button size="sm" variant="outline" onClick={resetFilters}>
                      Reset filter
                    </Button>
                  }
                />
              ) : (
                <DataTable
                  label="Daftar stok"
                  columns={columns}
                  rows={visible}
                  rowKey={(r) => r.id}
                  rowLabel={rowName}
                  onRowClick={openAdjust}
                  selection={{ selected: checked, onChange: setChecked }}
                  actions={(r) => [
                    { label: "Barang masuk", onSelect: () => openAdjust(r, "in") },
                    ...(Number(r.quantity_on_hand) > 0
                      ? [{ label: "Barang keluar", onSelect: () => openAdjust(r, "out") }]
                      : []),
                    { label: "Hitung ulang", onSelect: () => openAdjust(r, "count") },
                    { label: "Riwayat stok", onSelect: () => setHistoryRow(r) },
                  ]}
                  mobile={(r) => (
                    <span className="flex items-center justify-between gap-3">
                      {identity(r)}
                      <span className="flex shrink-0 flex-col items-end gap-1 text-sm">
                        {quantity(r)}
                        {stockStatus(r) !== "ok" && statusMark(r)}
                      </span>
                    </span>
                  )}
                  footer={
                    <ResultCount
                      shown={visible.length}
                      total={rows.length}
                      noun="baris stok"
                      onReset={filtered ? resetFilters : undefined}
                    />
                  }
                />
              )}
            </>
          )}
        </>
      )}

      {tab === "stock" && checkedRows.length > 0 && (
        <div
          role="region"
          aria-label="Aksi barang terpilih"
          className="sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-primary/40 bg-card p-3 shadow-lg"
        >
          <p className="mr-auto text-sm font-medium tabular-nums" aria-live="polite">
            {checkedRows.length} barang dipilih
            {checkedRows.length > MAX_SELECTION && ` (hanya ${MAX_SELECTION} pertama yang dibawa)`}
          </p>
          <Button variant="ghost" size="sm" onClick={() => setChecked(new Set())}>
            Batal pilih
          </Button>
          <Link
            href={`/purchases/new?restock=${checkedParam}`}
            className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-lg")}
          >
            <Truck className="h-4 w-4" /> Buat pembelian
          </Link>
          <Link href={`/stock/bulk?rows=${checkedParam}`} className={cn(buttonVariants({ size: "sm" }), "rounded-lg")}>
            <ListChecks className="h-4 w-4" /> Sesuaikan stok
          </Link>
        </div>
      )}

      {outlet && (
        <StockAdjustDialog
          row={selected}
          nextRow={nextRow}
          initialMode={startMode}
          outletId={outlet.id}
          onClose={() => setSelected(null)}
          onSaved={(goNext, mode) => {
            setStartMode(mode);
            setSelected(goNext ? nextRow : null);
            reloadStock();
          }}
          onReorderSaved={reloadStock}
        />
      )}
      {outlet && historyRow && (
        <StockHistoryModal
          row={historyRow}
          outletId={outlet.id}
          onClose={() => setHistoryRow(null)}
          onAdjust={() => {
            setHistoryRow(null);
            openAdjust(historyRow);
          }}
        />
      )}
    </Page>
  );
}
