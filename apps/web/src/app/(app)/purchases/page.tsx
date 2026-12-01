"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PackagePlus, Plus, SearchX, Truck } from "lucide-react";
import { ReceiveModal } from "@/components/purchases/receive-modal";
import { SupplierFormModal } from "@/components/purchases/supplier-form-modal";
import { SupplierPanel, supplierStats } from "@/components/purchases/supplier-panel";
import { AvatarBlock } from "@/components/ui/avatar-block";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, DataTableSkeleton, ResultCount, type Column } from "@/components/ui/data-table";
import { DATE_PRESETS } from "@/components/ui/date-range";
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
import { apiClient, ApiError } from "@/lib/api-client";
import { localIsoDate } from "@/lib/dates";
import { formatCurrency } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import {
  canCancelOrder,
  canPayOrder,
  canReceiveOrder,
  completeLines,
  dueLabel,
  lineName,
  outstanding,
  PAYMENT_STATE,
  paymentState,
  PO_STATUS,
  shortDate,
  waitingDays,
} from "@/lib/purchases";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { Outlet, PurchaseOrder, PurchaseOrderPage, PurchaseSummary, Supplier } from "@/lib/types";

type Filter = "all" | "draft" | "incoming" | "received" | "cancelled";
type PaymentFilter = "all" | "unpaid" | "overdue" | "paid";
type Period = "all" | "week" | "month" | "thisMonth" | "lastMonth";

const PERIODS: Array<{ value: Period; label: string }> = [
  { value: "all", label: "Semua waktu" },
  { value: "week", label: DATE_PRESETS.week.label },
  { value: "month", label: DATE_PRESETS.month.label },
  { value: "thisMonth", label: DATE_PRESETS.thisMonth.label },
  { value: "lastMonth", label: DATE_PRESETS.lastMonth.label },
];

function matches(order: PurchaseOrder, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "incoming") return canReceiveOrder(order);
  return order.status === filter;
}

function matchesPayment(order: PurchaseOrder, filter: PaymentFilter) {
  if (filter === "all") return true;
  const state = paymentState(order);
  if (filter === "paid") return state === "paid";
  if (filter === "overdue") return state === "overdue";
  return canPayOrder(order);
}

// useSearchParams butuh batas Suspense saat halaman dirender statis.
export default function PurchasesPage() {
  return (
    <Suspense fallback={null}>
      <Purchases />
    </Suspense>
  );
}

function Purchases() {
  const ready = useManagementGuard();
  const router = useRouter();
  const params = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") === "suppliers" ? "suppliers" : "orders");
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [summary, setSummary] = useState<PurchaseSummary | null>(null);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [payFilter, setPayFilter] = useState<PaymentFilter>("all");
  const [outletFilter, setOutletFilter] = useState("all");
  const [period, setPeriod] = useState<Period>("all");
  // Tautan dari Dashboard: ?bayar=unpaid|overdue, ?status=incoming
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const pay = query.get("bayar");
    if (pay === "unpaid" || pay === "overdue") setPayFilter(pay);
    if (query.get("status") === "incoming") setFilter("incoming");
  }, []);
  const [supplierQuery, setSupplierQuery] = useState("");

  const [receiving, setReceiving] = useState<PurchaseOrder | null>(null);
  const [pendingCancel, setPendingCancel] = useState<PurchaseOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Supplier | null>(null);
  const [supplierForm, setSupplierForm] = useState<{ supplier: Supplier | null } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Supplier | null>(null);

  // Tautan lama dari halaman Stok (/purchases?restock=…) → formulir PO baru.
  const restock = params.get("restock");
  useEffect(() => {
    if (restock) router.replace(`/purchases/new?restock=${restock}`);
  }, [restock, router]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [supplierList, page, outletList, totals] = await Promise.all([
        apiClient.get<Supplier[]>("/procurement/suppliers"),
        apiClient.get<PurchaseOrderPage>("/procurement/purchase-orders"),
        apiClient.get<Outlet[]>("/tenant/outlets"),
        apiClient.get<PurchaseSummary>("/procurement/summary"),
      ]);
      setSuppliers(supplierList);
      setOrders(page.items);
      setNextBefore(page.next_before);
      setSummary(totals);
      setOutlets(outletList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat data pembelian.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  /** PO lama yang sudah selesai & lunas dimuat bertahap; PO aktif selalu ada di halaman pertama. */
  async function loadOlder() {
    if (!nextBefore) return;
    setLoadingOlder(true);
    try {
      const page = await apiClient.get<PurchaseOrderPage>(
        `/procurement/purchase-orders?before=${encodeURIComponent(nextBefore)}`,
      );
      setOrders((current) => {
        const known = new Set(current.map((o) => o.id));
        return [...current, ...page.items.filter((o) => !known.has(o.id))].sort((a, b) =>
          b.created_at.localeCompare(a.created_at),
        );
      });
      setNextBefore(page.next_before);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal memuat PO lama.");
    } finally {
      setLoadingOlder(false);
    }
  }

  function chooseTab(next: string) {
    setTab(next);
    window.history.replaceState(null, "", next === "suppliers" ? "?tab=suppliers" : window.location.pathname);
  }

  async function markOrdered(order: PurchaseOrder) {
    setBusy(true);
    try {
      await apiClient.post(`/procurement/purchase-orders/${order.id}/order`);
      toast.success(`${order.po_number} ditandai sudah dipesan.`);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal memperbarui PO.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelOrder() {
    if (!pendingCancel) return;
    setBusy(true);
    try {
      await apiClient.post(`/procurement/purchase-orders/${pendingCancel.id}/cancel`);
      toast.success(`${pendingCancel.po_number} dibatalkan.`);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal membatalkan PO.");
    } finally {
      setBusy(false);
      setPendingCancel(null);
    }
  }

  async function deleteSupplier() {
    if (!pendingDelete) return;
    setBusy(true);
    try {
      await apiClient.delete(`/procurement/suppliers/${pendingDelete.id}`);
      toast.success(`${pendingDelete.name} dihapus.`);
      setPanel(null);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menghapus supplier.");
    } finally {
      setBusy(false);
      setPendingDelete(null);
    }
  }

  // Dari server: dihitung atas seluruh PO, bukan hanya yang sudah dimuat.
  const stats = {
    incoming: summary?.incoming.count ?? 0,
    incomingValue: summary?.incoming.value ?? "0",
    late: summary?.incoming.late ?? 0,
    drafts: summary?.drafts.count ?? 0,
    draftValue: summary?.drafts.value ?? "0",
    debt: summary?.debt.total ?? "0",
    debtCount: summary?.debt.count ?? 0,
    overdue: summary?.debt.overdue ?? 0,
  };
  const statsOf = (supplier: Supplier) => supplierStats(supplier, summary);

  const range = period === "all" ? null : DATE_PRESETS[period].range();
  const visibleOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (!matches(o, filter) || !matchesPayment(o, payFilter)) return false;
      if (outletFilter !== "all" && o.outlet.id !== outletFilter) return false;
      if (range) {
        const day = localIsoDate(new Date(o.created_at));
        if (day < range.from || day > range.to) return false;
      }
      return (
        !q ||
        [o.po_number, o.supplier?.name, o.outlet.name, ...o.items.map(lineName)].some((v) => v?.toLowerCase().includes(q))
      );
    });
  }, [orders, query, filter, payFilter, outletFilter, range]);

  const visibleSuppliers = useMemo(() => {
    const q = supplierQuery.trim().toLowerCase();
    return suppliers.filter(
      (s) => !q || [s.name, s.contact_person, s.phone, s.email].some((v) => v?.toLowerCase().includes(q)),
    );
  }, [suppliers, supplierQuery]);

  const filtered =
    query.trim() !== "" || filter !== "all" || payFilter !== "all" || outletFilter !== "all" || period !== "all";
  function resetFilters() {
    setQuery("");
    setFilter("all");
    setPayFilter("all");
    setOutletFilter("all");
    setPeriod("all");
  }

  const statusBadges = (o: PurchaseOrder) => {
    const pay = paymentState(o);
    return (
      <span className="flex flex-wrap gap-1">
        <Badge variant={PO_STATUS[o.status].variant}>
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
          {PO_STATUS[o.status].label}
        </Badge>
        {pay && pay !== "unpaid" && <Badge variant={PAYMENT_STATE[pay].variant}>{PAYMENT_STATE[pay].label}</Badge>}
      </span>
    );
  };

  const itemSummary = (o: PurchaseOrder) => {
    const names = o.items.slice(0, 2).map(lineName).join(", ");
    return o.items.length > 2 ? `${names} +${o.items.length - 2} lainnya` : names;
  };

  const waitingText = (o: PurchaseOrder) => {
    const days = waitingDays(o);
    if (days === null) return null;
    return (
      <span className={cn("text-xs", days >= 7 ? "text-warning" : "text-muted-foreground")}>
        {days === 0 ? "Dipesan hari ini" : `Menunggu ${days} hari`}
      </span>
    );
  };

  const amountCell = (o: PurchaseOrder) => {
    const left = outstanding(o);
    const due = dueLabel(o);
    return (
      <span className="flex flex-col items-end whitespace-nowrap">
        <span className="font-semibold">{formatCurrency(o.total_amount)}</span>
        {canPayOrder(o) && (
          <>
            <span className="text-xs text-muted-foreground">Sisa {formatCurrency(left)}</span>
            {due && (
              <span className={cn("text-xs", paymentState(o) === "overdue" ? "text-destructive" : "text-muted-foreground")}>
                {due}
              </span>
            )}
          </>
        )}
      </span>
    );
  };

  const orderColumns: Array<Column<PurchaseOrder>> = [
    {
      key: "po",
      header: "Purchase order",
      cell: (o) => (
        <span className="block min-w-0">
          <span className="block whitespace-nowrap font-medium">{o.po_number}</span>
          <span className="block text-xs text-muted-foreground">{shortDate(o.created_at)}</span>
        </span>
      ),
    },
    {
      key: "supplier",
      header: "Supplier",
      cell: (o) => (
        <span className="block">
          <span className={o.supplier ? "block" : "block text-muted-foreground"}>{o.supplier?.name ?? "Tanpa supplier"}</span>
          <span className="block text-xs text-muted-foreground">{o.outlet.name}</span>
        </span>
      ),
    },
    {
      key: "items",
      header: "Barang",
      from: "2xl",
      cell: (o) => <span className="line-clamp-2 text-muted-foreground">{itemSummary(o)}</span>,
    },
    {
      key: "progress",
      header: "Penerimaan",
      from: "xl",
      cell: (o) => {
        if (o.status === "draft" || o.status === "cancelled") return <span className="text-muted-foreground">—</span>;
        const done = completeLines(o);
        return (
          <span className="flex w-36 flex-col gap-1">
            <span className="text-xs text-muted-foreground">
              {done}/{o.items.length} barang lengkap
            </span>
            <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full rounded-full bg-primary"
                style={{ width: `${(done / Math.max(o.items.length, 1)) * 100}%` }}
              />
            </span>
            {waitingText(o)}
          </span>
        );
      },
    },
    { key: "status", header: "Status", cell: statusBadges },
    { key: "total", header: "Tagihan", align: "right", cell: amountCell },
    {
      key: "quick",
      header: "",
      align: "right",
      from: "xl",
      cell: (o) =>
        canReceiveOrder(o) ? (
          <Button
            size="sm"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation();
              setReceiving(o);
            }}
          >
            Terima
          </Button>
        ) : null,
    },
  ];

  const supplierColumns: Array<Column<Supplier>> = [
    {
      key: "name",
      header: "Supplier",
      cell: (s) => (
        <span className="flex items-center gap-3">
          <AvatarBlock name={s.name} seed={s.id} />
          <span className="min-w-0">
            <span className="block font-medium">{s.name}</span>
            <span className="block text-xs text-muted-foreground">{s.contact_person || "Tanpa nama kontak"}</span>
          </span>
        </span>
      ),
    },
    { key: "phone", header: "Telepon", cell: (s) => s.phone || <span className="text-muted-foreground">—</span> },
    {
      key: "orders",
      header: "PO",
      from: "lg",
      align: "right",
      cell: (s) => {
        const st = statsOf(s);
        return (
          <span className="flex flex-col items-end">
            <span>{st.count}</span>
            {st.open > 0 && <span className="text-xs text-muted-foreground">{st.open} berjalan</span>}
          </span>
        );
      },
    },
    {
      key: "spent",
      header: "Total belanja",
      from: "xl",
      align: "right",
      cell: (s) => formatCurrency(statsOf(s).spent),
    },
    {
      key: "debt",
      header: "Utang",
      align: "right",
      cell: (s) => {
        const st = statsOf(s);
        if (Number(st.debt) <= 0) return <span className="text-muted-foreground">—</span>;
        return (
          <span className="flex flex-col items-end">
            <span className={cn("font-semibold", st.overdue && "text-destructive")}>{formatCurrency(st.debt)}</span>
            {st.overdue > 0 && <span className="text-xs text-destructive">{st.overdue} lewat jatuh tempo</span>}
          </span>
        );
      },
    },
  ];

  if (!ready || restock) return null;

  const newOrder = (size?: "sm") => (
    <Link href="/purchases/new" className={buttonVariants({ size })}>
      <Plus className="h-4 w-4" /> PO baru
    </Link>
  );
  const newSupplier = (size?: "sm") => (
    <Button size={size} onClick={() => setSupplierForm({ supplier: null })}>
      <Plus className="h-4 w-4" /> Supplier baru
    </Button>
  );

  return (
    <Page width="full">
      <PageHeader
        title="Pembelian"
        description="Pesan barang ke supplier, catat penerimaan dan pembayarannya — stok & HPP ikut diperbarui"
        action={tab === "orders" ? newOrder() : newSupplier()}
      />
      <Tabs
        items={[
          { value: "orders", label: "Purchase Order", count: loading ? undefined : orders.length },
          { value: "suppliers", label: "Supplier", count: loading ? undefined : suppliers.length },
        ]}
        value={tab}
        onChange={chooseTab}
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <>
          <SkeletonStatCards count={3} className="sm:grid-cols-3" />
          <DataTableSkeleton label="Memuat pembelian" rows={5} />
        </>
      ) : tab === "suppliers" ? (
        suppliers.length === 0 ? (
          <EmptyState
            icon={Truck}
            title="Belum ada supplier"
            description="Simpan supplier langganan beserta nomor WhatsApp-nya supaya PO bisa dikirim langsung dari sini."
            action={newSupplier("sm")}
          />
        ) : (
          <>
            <SearchInput
              value={supplierQuery}
              onChange={setSupplierQuery}
              label="Cari supplier"
              placeholder="Cari nama, kontak, atau telepon…"
              className="xl:w-[26rem]"
            />
            {visibleSuppliers.length === 0 ? (
              <EmptyState icon={SearchX} title="Tidak ada supplier yang cocok" description="Ubah kata kunci." />
            ) : (
              <DataTable
                label="Daftar supplier"
                columns={supplierColumns}
                rows={visibleSuppliers}
                rowKey={(s) => s.id}
                rowLabel={(s) => s.name}
                onRowClick={setPanel}
                actions={(supplier) => [
                  { label: "Lihat detail", onSelect: () => setPanel(supplier) },
                  { label: "PO baru", onSelect: () => router.push(`/purchases/new?supplier=${supplier.id}`) },
                  { label: "Ubah", onSelect: () => setSupplierForm({ supplier }) },
                  {
                    label: "Hapus",
                    destructive: true,
                    onSelect: () =>
                      statsOf(supplier).open > 0
                        ? toast.error(`${supplier.name} masih punya PO berjalan — selesaikan atau batalkan dulu.`)
                        : setPendingDelete(supplier),
                  },
                ]}
                mobile={(s) => {
                  const st = statsOf(s);
                  return (
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{s.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[s.contact_person, s.phone].filter(Boolean).join(" · ") || "Belum ada kontak"}
                        </span>
                      </span>
                      {Number(st.debt) > 0 && (
                        <span className={cn("shrink-0 text-sm font-semibold tabular-nums", st.overdue && "text-destructive")}>
                          {formatCurrency(st.debt)}
                        </span>
                      )}
                    </span>
                  );
                }}
                footer={<ResultCount shown={visibleSuppliers.length} total={suppliers.length} noun="supplier" />}
              />
            )}
          </>
        )
      ) : orders.length === 0 ? (
        !error && (
          <EmptyState
            icon={PackagePlus}
            title="Belum ada purchase order"
            description="Alurnya: buat draf → kirim ke supplier & tandai dipesan → catat penerimaan saat barang datang (stok & HPP ikut naik) → catat pembayaran."
            action={newOrder("sm")}
          />
        )
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatCard
              label="Menunggu barang"
              value={String(stats.incoming)}
              hint={
                stats.incoming
                  ? `Senilai ${formatCurrency(stats.incomingValue)}${stats.late ? ` · ${stats.late} lebih dari 7 hari` : ""}`
                  : "Tidak ada pesanan berjalan"
              }
              active={filter === "incoming"}
              onClick={() => setFilter(filter === "incoming" ? "all" : "incoming")}
            />
            <StatCard
              label="Draf"
              value={String(stats.drafts)}
              hint={stats.drafts ? `${formatCurrency(stats.draftValue)} belum dipesan` : "Tidak ada"}
              active={filter === "draft"}
              onClick={() => setFilter(filter === "draft" ? "all" : "draft")}
            />
            <StatCard
              label="Utang ke supplier"
              value={formatCurrency(stats.debt)}
              hint={
                stats.debtCount
                  ? `${stats.debtCount} PO belum lunas${stats.overdue ? ` · ${stats.overdue} lewat jatuh tempo` : ""}`
                  : "Semua sudah lunas"
              }
              accent={stats.overdue ? "negative" : undefined}
              active={payFilter !== "all"}
              onClick={() => setPayFilter(payFilter !== "all" ? "all" : stats.overdue ? "overdue" : "unpaid")}
            />
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <SearchInput
                value={query}
                onChange={setQuery}
                label="Cari purchase order"
                placeholder="Cari no. PO, supplier, atau barang…"
                className="w-full xl:w-[26rem]"
              />
              {outlets.length > 1 && (
                <Select
                  aria-label="Filter outlet"
                  value={outletFilter}
                  onChange={(e) => setOutletFilter(e.target.value)}
                  className="w-full sm:w-48"
                >
                  <option value="all">Semua outlet</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              )}
              <Select
                aria-label="Filter pembayaran"
                value={payFilter}
                onChange={(e) => setPayFilter(e.target.value as PaymentFilter)}
                className="w-full sm:w-48"
              >
                <option value="all">Semua pembayaran</option>
                <option value="unpaid">Belum lunas</option>
                <option value="overdue">Lewat jatuh tempo</option>
                <option value="paid">Lunas</option>
              </Select>
              <Select
                aria-label="Filter tanggal dibuat"
                value={period}
                onChange={(e) => setPeriod(e.target.value as Period)}
                className="w-full sm:w-44"
              >
                {PERIODS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </div>
            <FilterChips
              label="Filter status"
              value={filter}
              onChange={setFilter}
              options={(
                [
                  ["all", "Semua"],
                  ["draft", "Draf"],
                  ["incoming", "Menunggu barang"],
                  ["received", "Diterima"],
                  ["cancelled", "Dibatalkan"],
                ] as const
              ).map(([value, label]) => ({
                value,
                label,
                count: orders.filter((o) => matches(o, value)).length,
              }))}
            />
          </div>

          {visibleOrders.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Tidak ada PO yang cocok"
              description="Ubah kata kunci atau filter."
              action={
                <Button size="sm" variant="outline" onClick={resetFilters}>
                  Reset filter
                </Button>
              }
            />
          ) : (
            <DataTable
              label="Daftar purchase order"
              columns={orderColumns}
              rows={visibleOrders}
              rowKey={(o) => o.id}
              rowLabel={(o) => o.po_number}
              onRowClick={(o) => router.push(`/purchases/${o.id}`)}
              actions={(o) => [
                { label: "Lihat detail", onSelect: () => router.push(`/purchases/${o.id}`) },
                ...(o.status === "draft"
                  ? [
                      { label: "Ubah draf", onSelect: () => router.push(`/purchases/${o.id}/edit`) },
                      { label: "Tandai dipesan", onSelect: () => void markOrdered(o) },
                    ]
                  : []),
                ...(canReceiveOrder(o) ? [{ label: "Terima barang", onSelect: () => setReceiving(o) }] : []),
                ...(canPayOrder(o)
                  ? [{ label: "Catat pembayaran", onSelect: () => router.push(`/purchases/${o.id}`) }]
                  : []),
                ...(canCancelOrder(o) && Number(o.amount_paid) === 0
                  ? [{ label: "Batalkan PO", onSelect: () => setPendingCancel(o), destructive: true }]
                  : []),
              ]}
              mobile={(o) => (
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{o.supplier?.name ?? o.po_number}</span>
                    <span className="block truncate text-xs text-muted-foreground">{itemSummary(o)}</span>
                    <span className="block text-xs text-muted-foreground">
                      {shortDate(o.created_at)}
                      {waitingDays(o) !== null && ` · menunggu ${waitingDays(o)} hari`}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1 text-sm tabular-nums">
                    {amountCell(o)}
                    {statusBadges(o)}
                  </span>
                </span>
              )}
              footer={
                <ResultCount
                  shown={visibleOrders.length}
                  total={orders.length}
                  noun="PO"
                  onReset={filtered ? resetFilters : undefined}
                />
              }
            />
          )}
          {nextBefore && (
            <div className="flex flex-col items-center gap-1.5">
              <Button variant="outline" disabled={loadingOlder} onClick={() => void loadOlder()}>
                {loadingOlder ? "Memuat..." : "Muat PO lebih lama"}
              </Button>
              <p className="text-xs text-muted-foreground">
                PO yang masih berjalan atau belum lunas selalu tampil; yang sudah selesai dimuat bertahap.
              </p>
            </div>
          )}
        </>
      )}

      {receiving && (
        <ReceiveModal order={receiving} onSaved={() => void load()} onClose={() => setReceiving(null)} />
      )}
      {panel && !supplierForm && !pendingDelete && (
        <SupplierPanel
          supplier={panel}
          stats={statsOf(panel)}
          onEdit={() => setSupplierForm({ supplier: panel })}
          onDelete={() => setPendingDelete(panel)}
          onClose={() => setPanel(null)}
        />
      )}
      {supplierForm && (
        <SupplierFormModal
          supplier={supplierForm.supplier}
          onSaved={(saved) => {
            setPanel((p) => (p && p.id === saved.id ? saved : p));
            void load();
          }}
          onClose={() => setSupplierForm(null)}
        />
      )}

      <ConfirmDialog
        open={!!pendingCancel}
        title="Batalkan purchase order?"
        description={`${pendingCancel?.po_number ?? ""} akan ditandai dibatalkan dan tidak bisa dipesan lagi.`}
        confirmLabel="Batalkan PO"
        destructive
        busy={busy}
        onConfirm={() => void cancelOrder()}
        onClose={() => setPendingCancel(null)}
      />
      <ConfirmDialog
        open={!!pendingDelete}
        title="Hapus supplier?"
        description={`"${pendingDelete?.name ?? ""}" akan dihapus. Purchase order lama tetap tersimpan.`}
        confirmLabel="Hapus"
        destructive
        busy={busy}
        onConfirm={() => void deleteSupplier()}
        onClose={() => setPendingDelete(null)}
      />
    </Page>
  );
}
