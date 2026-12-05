"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { LayoutGrid, Plus, RefreshCw, SearchX, ShoppingCart } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Page } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { Skeleton, SkeletonRegion, SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { Tabs } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import type { RowMenuItem } from "@/components/ui/row-menu";
import { HeldOrdersBoard } from "@/components/orders/held-orders-board";
import { TableCard, TableCardSkeleton } from "@/components/tables/table-card";
import { TableFormModal } from "@/components/tables/table-form-modal";
import { apiClient, ApiError } from "@/lib/api-client";
import { getUser } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/format";
import { elapsedLabel } from "@/lib/elapsed";
import { addMoney } from "@/lib/money";
import { holdAge } from "@/lib/held-orders";
import { MANAGEMENT_ROLES } from "@/lib/hooks/use-management-guard";
import { useOpenOrdersCount } from "@/lib/hooks/use-open-orders-count";
import { useActiveOutlet, useOutletStore } from "@/lib/stores/outlet-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import {
  effectiveTableStatus,
  groupTablesByArea,
  tableAreas,
  tableMatches,
  TABLE_STATUS_LABEL,
} from "@/lib/tables";
import type { DiningTable, OpenBillTransaction, TableStatus } from "@/lib/types";

type Tab = "tables" | "orders";
type StatusFilter = "all" | TableStatus;

// Kartu min. 14.5rem → 1 kolom ponsel, 2–3 tablet, 4 di 1366px, 6 di 1920px.
const GRID = "grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,14.5rem),1fr))]";

export default function TablesPage() {
  const [canManage, setCanManage] = useState(false);

  // Outlet yang dipilih di topbar (diisi layout); halaman dimuat ulang saat diganti.
  const outlet = useActiveOutlet();
  const outletsLoaded = useOutletStore((s) => s.loaded);
  // Usaha tanpa fitur meja tetap butuh halaman ini: order yang ditahan (F8) di
  // kasir dilanjutkan dari sini — hanya denah mejanya yang disembunyikan.
  const tablesEnabled = !!useBusinessSettings()?.enable_tables;
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [openBills, setOpenBills] = useState<OpenBillTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { setCount: setOpenOrdersCount } = useOpenOrdersCount();

  const [tab, setTab] = useState<Tab>("tables");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [areaFilter, setAreaFilter] = useState("all");
  const [form, setForm] = useState<{ open: boolean; table: DiningTable | null }>({ open: false, table: null });

  useEffect(() => {
    const user = getUser();
    setCanManage(!!user && MANAGEMENT_ROLES.includes(user.role));
    // ?tab=order dari tautan "Order ditahan" di kasir.
    if (new URLSearchParams(window.location.search).get("tab") === "order") setTab("orders");
  }, []);

  function changeTab(next: Tab) {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "orders") url.searchParams.set("tab", "order");
    else url.searchParams.delete("tab");
    window.history.replaceState(null, "", url);
  }

  // silent = muat ulang di latar (otomatis / tombol muat ulang) tanpa skeleton.
  async function loadAll(silent = false) {
    if (!outlet) return;
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [tableList, bills] = await Promise.all([
        tablesEnabled ? apiClient.get<DiningTable[]>(`/tenant/outlets/${outlet.id}/tables`) : Promise.resolve([]),
        apiClient.get<OpenBillTransaction[]>(`/transactions/open?outlet_id=${outlet.id}`),
      ]);
      setTables(tableList);
      setOpenBills(bills);
      setOpenOrdersCount(bills.length);
      setUpdatedAt(Date.now());
    } catch (err) {
      // Gagal muat ulang di latar: data lama tetap tampil, cukup beri tahu.
      setError(err instanceof ApiError ? err.message : tablesEnabled ? "Gagal memuat meja." : "Gagal memuat order.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (outlet) loadAll();
    else if (outletsLoaded) setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlet?.id, outletsLoaded, tablesEnabled]);

  // Order bisa ditahan/dibayar dari perangkat kasir lain — segarkan tiap 30 detik
  // selama tab terlihat, dan langsung saat tab kembali aktif.
  useEffect(() => {
    if (!outlet) return;
    const refresh = () => {
      if (document.visibilityState === "visible") void loadAll(true);
    };
    const timer = setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlet?.id, tablesEnabled]);

  // Jam dinding untuk "sudah berapa lama" — diperbarui tiap menit tanpa memuat ulang data.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const billByTable = useMemo(() => {
    const map = new Map<string, OpenBillTransaction>();
    for (const bill of openBills) if (bill.dining_table_id) map.set(bill.dining_table_id, bill);
    return map;
  }, [openBills]);
  const walkInBills = useMemo(() => openBills.filter((b) => !b.dining_table_id), [openBills]);
  const areas = useMemo(() => tableAreas(tables), [tables]);

  const statusOf = (table: DiningTable) => effectiveTableStatus(table, billByTable.get(table.id));

  const stats = useMemo(() => {
    const counts: Record<TableStatus, number> = { available: 0, occupied: 0, reserved: 0, inactive: 0 };
    let guests = 0;
    let seats = 0;
    let oldest: { table: DiningTable; bill: OpenBillTransaction } | null = null;
    for (const table of tables) {
      const bill = billByTable.get(table.id);
      const status = effectiveTableStatus(table, bill);
      counts[status] += 1;
      if (status !== "inactive") seats += table.capacity ?? 0;
      if (bill) {
        guests += bill.guest_count ?? 0;
        if (!oldest || Date.parse(bill.created_at) < Date.parse(oldest.bill.created_at)) oldest = { table, bill };
      }
    }
    const inUse = tables.length - counts.inactive;
    return {
      counts,
      inUse,
      guests,
      seats,
      oldest,
      occupancy: inUse ? Math.round((counts.occupied / inUse) * 100) : 0,
      openTotal: addMoney(...openBills.map((b) => b.total)),
    };
  }, [tables, billByTable, openBills]);

  const visibleGroups = useMemo(() => {
    const list = tables.filter((table) => {
      const bill = billByTable.get(table.id);
      if (statusFilter !== "all" && effectiveTableStatus(table, bill) !== statusFilter) return false;
      if (areaFilter !== "all" && (table.area?.trim() || "") !== areaFilter) return false;
      return tableMatches(table, bill, query);
    });
    return groupTablesByArea(list);
  }, [tables, billByTable, statusFilter, areaFilter, query]);
  const visibleCount = visibleGroups.reduce((n, g) => n + g.tables.length, 0);
  const filtered = statusFilter !== "all" || areaFilter !== "all" || !!query.trim();

  function resetFilters() {
    setQuery("");
    setStatusFilter("all");
    setAreaFilter("all");
  }

  async function setTableStatus(table: DiningTable, status: TableStatus, message: string) {
    if (!outlet) return;
    try {
      const saved = await apiClient.patch<DiningTable>(`/tenant/outlets/${outlet.id}/tables/${table.id}`, { status });
      setTables((list) => list.map((t) => (t.id === saved.id ? saved : t)));
      toast.success(message);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mengubah status meja.");
      void loadAll(true);
    }
  }

  function menuFor(table: DiningTable): RowMenuItem[] | undefined {
    if (!canManage) return undefined;
    const status = statusOf(table);
    const edit = { label: "Ubah meja", onSelect: () => setForm({ open: true, table }) };
    if (status === "occupied") return [edit];
    if (status === "inactive") {
      return [edit, { label: "Aktifkan lagi", onSelect: () => void setTableStatus(table, "available", `${table.name} aktif lagi.`) }];
    }
    return [
      edit,
      status === "reserved"
        ? { label: "Batalkan tanda dipesan", onSelect: () => void setTableStatus(table, "available", `${table.name} tersedia lagi.`) }
        : { label: "Tandai dipesan", onSelect: () => void setTableStatus(table, "reserved", `${table.name} ditandai dipesan.`) },
      {
        label: "Nonaktifkan meja",
        destructive: true,
        onSelect: () => void setTableStatus(table, "inactive", `${table.name} dinonaktifkan.`),
      },
    ];
  }

  const updatedLabel = updatedAt
    ? new Date(updatedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
    : null;

  const refreshButton = (
    <Tooltip content={updatedLabel ? `Diperbarui ${updatedLabel} · otomatis tiap 30 detik` : "Muat ulang"}>
      <Button
        variant="outline"
        size="icon"
        onClick={() => void loadAll(true)}
        disabled={refreshing}
        aria-label="Muat ulang denah meja"
        className="shrink-0 rounded-xl"
      >
        <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
      </Button>
    </Tooltip>
  );

  if (!tablesEnabled) {
    return (
      <Page width="full">
        <PageHeader
          title="Hold Order"
          description="Pesanan yang disimpan sementara dari kasir (F8) — tambah item, bayar, atau batalkan"
          action={
            <Link href="/transactions" className={buttonVariants({ variant: "outline" })}>
              <ShoppingCart className="h-4 w-4" /> Ke Kasir
            </Link>
          }
        />
        {error && <ErrorBanner message={error} onRetry={() => void loadAll()} />}
        <HeldOrdersBoard
          mode="page"
          // Tanpa fitur meja semua open bill tampil (termasuk sisa bill meja bila fitur baru dimatikan).
          bills={openBills}
          loading={loading}
          refreshing={refreshing}
          updatedAt={updatedAt}
          now={now}
          onRefresh={() => void loadAll(true)}
        />
      </Page>
    );
  }

  const statusChips = (["all", "available", "occupied", "reserved", "inactive"] as const)
    .filter((value) => value === "all" || stats.counts[value] > 0 || statusFilter === value)
    .map((value) => ({
      value,
      label: value === "all" ? "Semua" : TABLE_STATUS_LABEL[value],
      count: value === "all" ? tables.length : stats.counts[value],
    }));

  return (
    <Page width="full">
      <PageHeader
        title="Meja & Order"
        description="Pantau meja yang terisi, buka meja untuk tamu baru, dan lanjutkan order yang ditahan."
        action={
          <>
            <Link href="/transactions" className={buttonVariants({ variant: "outline" })}>
              <ShoppingCart className="h-4 w-4" /> Ke Kasir
            </Link>
            {canManage && (
              <Button onClick={() => setForm({ open: true, table: null })}>
                <Plus className="h-4 w-4" /> Meja baru
              </Button>
            )}
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void loadAll()} />}

      {loading ? (
        <SkeletonRegion label="Memuat meja" className="flex flex-col gap-4">
          <SkeletonStatCards count={4} className="lg:grid-cols-4" />
          <Skeleton className="h-10 w-72 rounded-lg" />
          <div className="flex flex-col gap-2 sm:flex-row">
            <Skeleton className="h-10 flex-1 rounded-xl sm:max-w-md" />
            <Skeleton className="h-10 w-full rounded-xl sm:w-48" />
          </div>
          <Skeleton className="h-4 w-24" />
          <div className={GRID}>
            {Array.from({ length: 8 }).map((_, i) => (
              <TableCardSkeleton key={i} />
            ))}
          </div>
        </SkeletonRegion>
      ) : (
        <>
          {tables.length > 0 && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard
                label="Meja terisi"
                value={`${stats.counts.occupied} dari ${stats.inUse}`}
                hint={`${stats.occupancy}% terpakai · ${stats.counts.available} kosong${stats.counts.reserved ? ` · ${stats.counts.reserved} dipesan` : ""}`}
                onClick={() => setStatusFilter((s) => (s === "occupied" ? "all" : "occupied"))}
                active={statusFilter === "occupied"}
              />
              <StatCard
                label="Tamu di meja"
                value={`${stats.guests} orang`}
                hint={stats.seats ? `Dari ${stats.seats} kursi aktif` : "Kapasitas meja belum diisi"}
              />
              <StatCard
                label="Tagihan berjalan"
                value={formatCurrency(stats.openTotal)}
                hint={`${stats.counts.occupied} meja · ${walkInBills.length} order tanpa meja`}
              />
              <StatCard
                label="Paling lama duduk"
                value={stats.oldest ? elapsedLabel(stats.oldest.bill.created_at, now) : "—"}
                hint={stats.oldest ? stats.oldest.table.name : "Belum ada meja terisi"}
                accent={stats.oldest && holdAge(stats.oldest.bill.created_at, now) === "stale" ? "negative" : undefined}
              />
            </div>
          )}

          <Tabs
            items={[
              { value: "tables", label: "Denah meja", count: tables.length },
              { value: "orders", label: "Order tanpa meja", count: walkInBills.length },
            ]}
            value={tab}
            onChange={(v) => changeTab(v as Tab)}
          />

          {tab === "orders" ? (
            walkInBills.length === 0 ? (
              <EmptyState
                icon={ShoppingCart}
                title="Tidak ada order tanpa meja"
                description="Order yang ditahan dari kasir (Hold Order, F8) tanpa memilih meja muncul di sini — misalnya bungkus atau pelanggan belum siap bayar."
                action={
                  <Link href="/transactions" className={cn(buttonVariants({ size: "sm" }), "rounded-lg")}>
                    <ShoppingCart className="h-4 w-4" /> Buka Kasir
                  </Link>
                }
              />
            ) : (
              <HeldOrdersBoard
                mode="page"
                bills={walkInBills}
                loading={false}
                refreshing={refreshing}
                updatedAt={updatedAt}
                now={now}
                onRefresh={() => void loadAll(true)}
              />
            )
          ) : tables.length === 0 ? (
            <EmptyState
              icon={LayoutGrid}
              title="Belum ada meja"
              description={
                canManage
                  ? "Tambahkan meja beserta areanya (mis. Indoor, Teras). Kasir bisa membuka meja dan mencatat pesanan per meja."
                  : "Minta pemilik atau manajer menambahkan meja."
              }
              action={
                canManage ? (
                  <Button size="sm" onClick={() => setForm({ open: true, table: null })}>
                    <Plus className="h-4 w-4" /> Meja baru
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <section aria-label="Denah meja" className="flex flex-col gap-4">
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <SearchInput
                    value={query}
                    onChange={setQuery}
                    label="Cari meja"
                    placeholder="Cari meja, area, pelanggan, atau no. order…"
                    className="flex-1 sm:max-w-md"
                  />
                  <div className="flex items-center gap-2 sm:ml-auto">
                    {areas.length > 1 && (
                      <Select
                        aria-label="Filter area"
                        value={areaFilter}
                        onChange={(e) => setAreaFilter(e.target.value)}
                        className="h-10 w-full rounded-xl sm:w-48"
                      >
                        <option value="all">Semua area</option>
                        {areas.map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </Select>
                    )}
                    {refreshButton}
                  </div>
                </div>
                <FilterChips label="Status meja" options={statusChips} value={statusFilter} onChange={setStatusFilter} />
              </div>

              {visibleCount === 0 ? (
                <EmptyState
                  icon={SearchX}
                  title="Tidak ada meja yang cocok"
                  description="Coba ganti kata kunci, status, atau area."
                  action={
                    <Button size="sm" variant="outline" onClick={resetFilters}>
                      Reset filter
                    </Button>
                  }
                />
              ) : (
                <>
                  {filtered && (
                    <p className="-mt-1 text-xs text-muted-foreground" aria-live="polite">
                      {visibleCount} dari {tables.length} meja ·{" "}
                      <button type="button" onClick={resetFilters} className="font-medium text-primary hover:underline">
                        Reset filter
                      </button>
                    </p>
                  )}
                  {visibleGroups.map((group) => {
                    const occupied = group.tables.filter((t) => statusOf(t) === "occupied").length;
                    const active = group.tables.filter((t) => statusOf(t) !== "inactive").length;
                    return (
                      <section key={group.area} aria-labelledby={`area-${group.area}`} className="flex flex-col gap-2.5">
                        <div className="flex items-baseline gap-2">
                          <h2 id={`area-${group.area}`} className="text-sm font-semibold">
                            {group.area}
                          </h2>
                          <span className="text-xs text-muted-foreground">
                            {occupied} dari {active} terisi
                          </span>
                        </div>
                        <div className={GRID}>
                          {group.tables.map((table) => (
                            <TableCard
                              key={table.id}
                              table={table}
                              bill={billByTable.get(table.id)}
                              now={now}
                              menuItems={menuFor(table)}
                            />
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </>
              )}
            </section>
          )}
        </>
      )}

      {outlet && canManage && (
        <TableFormModal
          open={form.open}
          onClose={() => setForm({ open: false, table: null })}
          outletId={outlet.id}
          table={form.table}
          tables={tables}
          areas={areas}
          onSaved={(saved, again) => {
            setTables((list) => (list.some((t) => t.id === saved.id) ? list.map((t) => (t.id === saved.id ? saved : t)) : [...list, saved]));
            toast.success(form.table ? `${saved.name} disimpan.` : `${saved.name} ditambahkan.`);
            if (!again) setForm({ open: false, table: null });
          }}
        />
      )}
    </Page>
  );
}
