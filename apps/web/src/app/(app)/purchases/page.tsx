"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PackagePlus, Plus, SearchX, Truck } from "lucide-react";
import { PurchaseOrderDetailModal } from "@/components/purchases/po-detail-modal";
import { PurchaseOrderFormModal } from "@/components/purchases/po-form-modal";
import { ReceiveModal } from "@/components/purchases/receive-modal";
import { SupplierFormModal } from "@/components/purchases/supplier-form-modal";
import { AvatarBlock } from "@/components/ui/avatar-block";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, DataTableSkeleton, ResultCount, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { Tabs } from "@/components/ui/tabs";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { addMoney } from "@/lib/money";
import {
  canCancelOrder,
  canReceiveOrder,
  completeLines,
  lineName,
  PO_STATUS,
  restockLines,
  shortDateTime,
  type DraftLine,
} from "@/lib/purchases";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import type { InventoryRow, ItemDetail, ItemVariant, Outlet, PurchaseOrder, Supplier } from "@/lib/types";

type Filter = "all" | "draft" | "incoming" | "received" | "cancelled";

function matches(order: PurchaseOrder, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "incoming") return canReceiveOrder(order);
  return order.status === filter;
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
  /** id baris stok yang mau direstok (dari halaman Stok). */
  const restockParam = params.get("restock");
  const handledRestock = useRef<string | null>(null);
  const [prefill, setPrefill] = useState<DraftLine[] | null>(null);
  const activeOutlet = useActiveOutlet();
  const [tab, setTab] = useState("orders");
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [items, setItems] = useState<ItemDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [supplierQuery, setSupplierQuery] = useState("");

  const [creating, setCreating] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [receiving, setReceiving] = useState<PurchaseOrder | null>(null);
  const [pendingCancel, setPendingCancel] = useState<PurchaseOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [supplierForm, setSupplierForm] = useState<{ supplier: Supplier | null } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Supplier | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [supplierList, orderList, outletList, itemList] = await Promise.all([
        apiClient.get<Supplier[]>("/procurement/suppliers"),
        apiClient.get<PurchaseOrder[]>("/procurement/purchase-orders"),
        apiClient.get<Outlet[]>("/tenant/outlets"),
        apiClient.get<ItemDetail[]>("/catalog/items"),
      ]);
      setSuppliers(supplierList);
      setOrders(orderList);
      setOutlets(outletList.filter((o) => o.is_active));
      setItems(itemList.filter((i) => i.track_stock));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat data pembelian.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  // Buka formulir PO terisi sesudah katalog & outlet aktif tersedia.
  useEffect(() => {
    if (!restockParam || loading || error || !activeOutlet) return;
    if (handledRestock.current === restockParam) return;
    handledRestock.current = restockParam;
    void (async () => {
      try {
        const ids = new Set(restockParam.split(","));
        const rows = (await apiClient.get<InventoryRow[]>(`/inventory?outlet_id=${activeOutlet.id}`)).filter((r) =>
          ids.has(r.id),
        );
        const withVariants = [...new Set(rows.filter((r) => r.variant_id).map((r) => r.item_id))];
        const variants = await Promise.all(
          withVariants.map((id) => apiClient.get<ItemVariant[]>(`/catalog/items/${id}/variants`)),
        );
        const lines = restockLines(rows, items, variants.flat());
        if (lines.length === 0) {
          toast.error("Barang terpilih tidak ditemukan di outlet ini.");
        } else {
          setPrefill(lines);
          setCreating(true);
        }
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : "Gagal menyiapkan usulan restok.");
      } finally {
        router.replace("/purchases", { scroll: false });
      }
    })();
  }, [restockParam, loading, error, activeOutlet, items, router]);

  async function mutateOrder(order: PurchaseOrder, action: "order" | "cancel") {
    setBusy(true);
    try {
      await apiClient.post(`/procurement/purchase-orders/${order.id}/${action}`);
      toast.success(action === "order" ? "PO ditandai sudah dipesan." : "PO dibatalkan.");
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal memperbarui PO.");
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
      toast.success("Supplier dihapus.");
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menghapus supplier.");
    } finally {
      setBusy(false);
      setPendingDelete(null);
    }
  }

  const stats = useMemo(() => {
    const incoming = orders.filter(canReceiveOrder);
    const drafts = orders.filter((o) => o.status === "draft");
    const received = orders.filter((o) => o.status === "received");
    return {
      incoming: incoming.length,
      incomingValue: addMoney(...incoming.map((o) => o.total_amount)),
      drafts: drafts.length,
      draftValue: addMoney(...drafts.map((o) => o.total_amount)),
      received: received.length,
      receivedValue: addMoney(...received.map((o) => o.total_amount)),
    };
  }, [orders]);

  const visibleOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter(
      (o) =>
        matches(o, filter) &&
        (!q ||
          [o.po_number, o.supplier?.name, o.outlet.name, ...o.items.map(lineName)].some((v) =>
            v?.toLowerCase().includes(q),
          )),
    );
  }, [orders, query, filter]);

  const visibleSuppliers = useMemo(() => {
    const q = supplierQuery.trim().toLowerCase();
    return suppliers.filter(
      (s) => !q || [s.name, s.contact_person, s.phone, s.email].some((v) => v?.toLowerCase().includes(q)),
    );
  }, [suppliers, supplierQuery]);

  const filtered = query.trim() !== "" || filter !== "all";
  function resetFilters() {
    setQuery("");
    setFilter("all");
  }

  const detail = orders.find((o) => o.id === detailId) ?? null;

  const statusBadge = (o: PurchaseOrder) => (
    <Badge variant={PO_STATUS[o.status].variant}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {PO_STATUS[o.status].label}
    </Badge>
  );

  const itemSummary = (o: PurchaseOrder) => {
    const names = o.items.slice(0, 2).map(lineName).join(", ");
    return o.items.length > 2 ? `${names} +${o.items.length - 2} lainnya` : names;
  };

  const orderColumns: Array<Column<PurchaseOrder>> = [
    {
      key: "po",
      header: "Purchase order",
      cell: (o) => (
        <span className="block min-w-0">
          <span className="block whitespace-nowrap font-medium">{o.po_number}</span>
          <span className="block text-xs text-muted-foreground">{shortDateTime(o.created_at)}</span>
        </span>
      ),
    },
    {
      key: "supplier",
      header: "Supplier",
      cell: (o) => (
        <span className="block">
          <span className={o.supplier ? "block" : "block text-muted-foreground"}>
            {o.supplier?.name ?? "Tanpa supplier"}
          </span>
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
        const done = completeLines(o);
        return (
          <span className="flex w-36 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">
              {done}/{o.items.length} item lengkap
            </span>
            <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full rounded-full bg-primary"
                style={{ width: `${(done / Math.max(o.items.length, 1)) * 100}%` }}
              />
            </span>
          </span>
        );
      },
    },
    { key: "status", header: "Status", cell: statusBadge },
    {
      key: "total",
      header: "Total",
      align: "right",
      cell: (o) => <span className="font-semibold">{formatCurrency(o.total_amount)}</span>,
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
      key: "email",
      header: "Email",
      from: "lg",
      cell: (s) => s.email || <span className="text-muted-foreground">—</span>,
    },
    {
      key: "address",
      header: "Alamat",
      from: "xl",
      cell: (s) => <span className="line-clamp-2 text-muted-foreground">{s.address || "—"}</span>,
    },
    {
      key: "orders",
      header: "PO",
      align: "right",
      cell: (s) => orders.filter((o) => o.supplier?.id === s.id).length,
    },
  ];

  if (!ready) return null;

  const newOrder = (size?: "sm") => (
    <Button size={size} onClick={() => setCreating(true)}>
      <Plus className="h-4 w-4" /> PO Baru
    </Button>
  );
  const newSupplier = (size?: "sm") => (
    <Button size={size} onClick={() => setSupplierForm({ supplier: null })}>
      <Plus className="h-4 w-4" /> Supplier Baru
    </Button>
  );

  return (
    <Page width="full">
      <PageHeader
        title="Pembelian"
        description="Pesan barang ke supplier dan catat penerimaannya — stok & HPP ikut diperbarui"
        action={tab === "orders" ? newOrder() : newSupplier()}
      />
      <Tabs
        items={[
          { value: "orders", label: "Purchase Order", count: loading ? undefined : orders.length },
          { value: "suppliers", label: "Supplier", count: loading ? undefined : suppliers.length },
        ]}
        value={tab}
        onChange={setTab}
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
            description="Tambahkan supplier untuk mengaitkan pembelian."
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
                onRowClick={(supplier) => setSupplierForm({ supplier })}
                actions={(supplier) => [
                  { label: "Ubah", onSelect: () => setSupplierForm({ supplier }) },
                  { label: "Hapus", onSelect: () => setPendingDelete(supplier), destructive: true },
                ]}
                mobile={(s) => (
                  <span className="flex flex-col">
                    <span className="truncate text-sm font-medium">{s.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {[s.contact_person, s.phone, s.email].filter(Boolean).join(" · ") || "Belum ada kontak"}
                    </span>
                  </span>
                )}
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
            description="Buat PO untuk mencatat pesanan barang ke supplier."
            action={newOrder("sm")}
          />
        )
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatCard
              label="Menunggu barang"
              value={String(stats.incoming)}
              hint={stats.incoming ? `Senilai ${formatCurrency(stats.incomingValue)}` : "Tidak ada pesanan berjalan"}
            />
            <StatCard
              label="Draf"
              value={String(stats.drafts)}
              hint={stats.drafts ? `${formatCurrency(stats.draftValue)} belum dipesan` : "Tidak ada"}
            />
            <StatCard
              label="Selesai diterima"
              value={String(stats.received)}
              hint={stats.received ? `Senilai ${formatCurrency(stats.receivedValue)}` : "Belum ada"}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <SearchInput
              value={query}
              onChange={setQuery}
              label="Cari purchase order"
              placeholder="Cari no. PO, supplier, atau barang…"
              className="w-full xl:w-[26rem]"
            />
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
              onRowClick={(o) => setDetailId(o.id)}
              actions={(o) => [
                { label: "Lihat detail", onSelect: () => setDetailId(o.id) },
                ...(o.status === "draft"
                  ? [{ label: "Tandai dipesan", onSelect: () => void mutateOrder(o, "order") }]
                  : []),
                ...(canReceiveOrder(o) ? [{ label: "Catat penerimaan", onSelect: () => setReceiving(o) }] : []),
                ...(canCancelOrder(o)
                  ? [{ label: "Batalkan PO", onSelect: () => setPendingCancel(o), destructive: true }]
                  : []),
              ]}
              mobile={(o) => (
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{o.supplier?.name ?? o.po_number}</span>
                    <span className="block truncate text-xs text-muted-foreground">{itemSummary(o)}</span>
                    <span className="block text-xs text-muted-foreground">{shortDateTime(o.created_at)}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1 text-sm font-semibold tabular-nums">
                    {formatCurrency(o.total_amount)}
                    {statusBadge(o)}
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
        </>
      )}

      {creating && (
        <PurchaseOrderFormModal
          outlets={outlets}
          suppliers={suppliers}
          items={items}
          defaultOutletId={activeOutlet?.id ?? ""}
          initialLines={prefill ?? undefined}
          onSaved={() => {
            setTab("orders");
            void load();
          }}
          onClose={() => {
            setCreating(false);
            setPrefill(null);
          }}
        />
      )}
      {detail && !receiving && !pendingCancel && (
        <PurchaseOrderDetailModal
          order={detail}
          busy={busy}
          onMarkOrdered={() => void mutateOrder(detail, "order")}
          onReceive={() => setReceiving(detail)}
          onCancel={() => setPendingCancel(detail)}
          onClose={() => setDetailId(null)}
        />
      )}
      {receiving && <ReceiveModal order={receiving} onSaved={() => void load()} onClose={() => setReceiving(null)} />}
      {supplierForm && (
        <SupplierFormModal
          supplier={supplierForm.supplier}
          onSaved={() => void load()}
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
        onConfirm={() => pendingCancel && void mutateOrder(pendingCancel, "cancel")}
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
