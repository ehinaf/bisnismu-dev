"use client";

import { Skeleton, SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { Page } from "@/components/ui/page";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ChevronRight, Clock, LayoutGrid, Plus, ReceiptText } from "lucide-react";
import { apiClient, ApiError } from "@/lib/api-client";
import { getUser } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/format";
import { elapsedLabel } from "@/lib/elapsed";
import { formatQuantity } from "@/lib/stock";
import { addMoney } from "@/lib/money";
import { useActiveOutlet, useOutletStore } from "@/lib/stores/outlet-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import type { DiningTable, OpenBillTransaction } from "@/lib/types";

const MANAGEMENT_ROLES = ["owner", "admin", "manager"];

const STATUS_VARIANT: Record<string, BadgeProps["variant"]> = {
  available: "success",
  occupied: "warning",
  reserved: "info",
  inactive: "muted",
};

const STATUS_LABEL: Record<string, string> = {
  available: "Tersedia",
  occupied: "Terisi",
  reserved: "Dipesan",
  inactive: "Nonaktif",
};

export default function TablesPage() {
  const router = useRouter();
  const [canManage, setCanManage] = useState(false);

  // Outlet yang dipilih di sidebar (diisi layout); halaman dimuat ulang saat diganti.
  const outlet = useActiveOutlet();
  const outletsLoaded = useOutletStore((s) => s.loaded);
  // Usaha tanpa fitur meja tetap butuh halaman ini: order yang ditahan (F8) di
  // kasir dilanjutkan dari sini — hanya denah mejanya yang disembunyikan.
  const tablesEnabled = !!useBusinessSettings()?.enable_tables;
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [openBills, setOpenBills] = useState<OpenBillTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [newTable, setNewTable] = useState({ name: "", area: "", capacity: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const user = getUser();
    setCanManage(!!user && MANAGEMENT_ROLES.includes(user.role));
  }, []);

  async function loadAll() {
    if (!outlet) return;
    setLoading(true);
    setError(null);
    try {
      const [tableList, bills] = await Promise.all([
        apiClient.get<DiningTable[]>(`/tenant/outlets/${outlet.id}/tables`),
        apiClient.get<OpenBillTransaction[]>(`/transactions/open?outlet_id=${outlet.id}`),
      ]);
      setTables(tableList);
      setOpenBills(bills);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat meja.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (outlet) loadAll();
    else if (outletsLoaded) setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outlet?.id, outletsLoaded]);

  const walkInBills = openBills.filter((b) => !b.dining_table_id);

  // Jam dinding untuk "sudah berapa lama" — diperbarui tiap menit tanpa memuat ulang data.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const itemCount = (bill: OpenBillTransaction) => formatQuantity(addMoney(...bill.items.map((i) => i.quantity)));

  function billForTable(tableId: string) {
    return openBills.find((b) => b.dining_table_id === tableId);
  }

  async function handleAddTable() {
    if (!outlet || !newTable.name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await apiClient.post(`/tenant/outlets/${outlet.id}/tables`, {
        name: newTable.name.trim(),
        area: newTable.area.trim() || undefined,
        capacity: newTable.capacity ? Number(newTable.capacity) : undefined,
      });
      setNewTable({ name: "", area: "", capacity: "" });
      setFormOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menambah meja.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page width="wide">
      <PageHeader
        title={tablesEnabled ? "Meja & Order" : "Hold Order"}
        description={tablesEnabled ? "Denah meja, open bill dine-in, dan order yang ditahan" : "Order yang ditahan di kasir (F8) — lanjutkan, tambah item, atau bayar"}
        action={
          canManage &&
          tablesEnabled && (
            <Button onClick={() => setFormOpen((v) => !v)}>
              <Plus className="h-4 w-4" /> Meja Baru
            </Button>
          )
        }
      />

      {error && <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}

      {formOpen && tablesEnabled && (
        <Card>
          <CardHeader>
            <CardTitle>Meja Baru</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="table-name">Nama</Label>
              <Input
                id="table-name"
                value={newTable.name}
                onChange={(e) => setNewTable((s) => ({ ...s, name: e.target.value }))}
                className="w-40"
                placeholder="Meja 5"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="table-area">Area</Label>
              <Input
                id="table-area"
                value={newTable.area}
                onChange={(e) => setNewTable((s) => ({ ...s, area: e.target.value }))}
                className="w-32"
                placeholder="Indoor"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="table-capacity">Kapasitas</Label>
              <Input
                id="table-capacity"
                type="number"
                min={1}
                value={newTable.capacity}
                onChange={(e) => setNewTable((s) => ({ ...s, capacity: e.target.value }))}
                className="w-24"
              />
            </div>
            <Button disabled={saving} onClick={handleAddTable}>
              {saving ? "Menyimpan..." : "Simpan"}
            </Button>
          </CardContent>
        </Card>
      )}

      {loading && !tablesEnabled ? (
        <Card>
          <CardContent className="p-0">
            <SkeletonRegion label="Memuat order">
              <SkeletonRows rows={4} />
            </SkeletonRegion>
          </CardContent>
        </Card>
      ) : loading ? (
        <SkeletonRegion label="Memuat meja" className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex min-h-[8.5rem] flex-col rounded-lg border border-border bg-card">
              <div className="flex items-start justify-between gap-2 px-4 pt-3.5">
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-3 w-28" />
                </div>
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <div className="mt-auto flex items-end justify-between gap-2 border-t border-border px-4 py-3">
                <Skeleton className="h-3 w-14" />
                <Skeleton className="h-4 w-20" />
              </div>
            </div>
          ))}
        </SkeletonRegion>
      ) : (
        <>
          {(walkInBills.length > 0 || !tablesEnabled) && (
            <section className="flex flex-col gap-2">
              {tablesEnabled && <h2 className="text-sm font-semibold">Order tanpa meja</h2>}
              {walkInBills.length === 0 ? (
                <EmptyState
                  icon={ReceiptText}
                  title="Belum ada order yang ditahan"
                  description="Tekan Hold Order (F8) di kasir untuk menahan pesanan dan membayarnya nanti."
                />
              ) : (
                <Card>
                  <CardContent className="divide-y divide-border p-0">
                    {walkInBills.map((bill) => (
                      <button
                        key={bill.id}
                        type="button"
                        onClick={() => router.push(`/tables/order-${bill.id}`)}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2 text-sm font-medium">
                            <span className="truncate">{bill.transaction_number}</span>
                            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-normal text-muted-foreground">
                              <Clock aria-hidden className="h-3 w-3" />
                              {elapsedLabel(bill.created_at, now)}
                            </span>
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {bill.items.map((i) => `${i.item_name_snapshot} ×${formatQuantity(i.quantity)}`).join(", ")}
                          </p>
                        </div>
                        <span className="text-sm font-semibold tabular-nums">{formatCurrency(bill.total)}</span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                      </button>
                    ))}
                  </CardContent>
                </Card>
              )}
            </section>
          )}

          {tablesEnabled &&
            (tables.length === 0 ? (
              <EmptyState
                icon={LayoutGrid}
                title="Belum ada meja"
                description={canManage ? "Tambahkan meja pertama untuk mulai." : "Hubungi admin untuk menambah meja."}
                action={
                  canManage ? (
                    <Button size="sm" onClick={() => setFormOpen(true)}>
                      <Plus className="h-4 w-4" /> Meja Baru
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3">
                {tables.map((table) => {
                  const bill = billForTable(table.id);
                  const disabled = table.status === "inactive";
                  const details = [table.area, table.capacity ? `${table.capacity} kursi` : null].filter(Boolean).join(" · ");
                  return (
                    <button
                      key={table.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => !disabled && router.push(`/tables/${table.id}`)}
                      className={cn(
                        "flex min-h-[8.5rem] touch-manipulation flex-col rounded-lg border bg-card text-left transition-colors duration-150",
                        bill ? "border-warning/50" : "border-border",
                        disabled
                          ? "cursor-not-allowed bg-muted/40 text-muted-foreground"
                          : "hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted",
                      )}
                    >
                      <span className="flex items-start justify-between gap-2 px-4 pt-3.5">
                        <span className="min-w-0">
                          <span className="block truncate text-base font-semibold">{table.name}</span>
                          {details && <span className="block truncate text-xs text-muted-foreground">{details}</span>}
                        </span>
                        <Badge variant={STATUS_VARIANT[table.status] ?? "muted"} className="shrink-0">
                          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
                          {STATUS_LABEL[table.status] ?? table.status}
                        </Badge>
                      </span>
                      {bill ? (
                        <span className="mt-auto flex items-end justify-between gap-2 border-t border-border px-4 py-3">
                          <span className="flex flex-col text-xs text-muted-foreground">
                            <span>
                              {itemCount(bill)} item
                              {bill.guest_count ? ` · ${bill.guest_count} tamu` : ""}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock aria-hidden className="h-3 w-3" />
                              {elapsedLabel(bill.created_at, now)}
                            </span>
                          </span>
                          <span className="text-base font-semibold tabular-nums">{formatCurrency(bill.total)}</span>
                        </span>
                      ) : (
                        <span className="mt-auto px-4 pb-3.5 text-xs text-muted-foreground">
                          {disabled ? "Tidak dipakai" : "Ketuk untuk buka pesanan"}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
        </>
      )}
    </Page>
  );
}
