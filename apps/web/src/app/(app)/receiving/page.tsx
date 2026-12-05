"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PackageCheck, RefreshCw, Truck } from "lucide-react";
import { ReceiveModal } from "@/components/purchases/receive-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonCard } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { getUser } from "@/lib/auth";
import { MANAGEMENT_ROLES } from "@/lib/hooks/use-management-guard";
import { PERMISSIONS, usePermissions } from "@/lib/hooks/use-permissions";
import { lineName, lineRemaining, lineUnit, PO_STATUS, waitingDays } from "@/lib/purchases";
import { formatQuantity } from "@/lib/stock";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { cn } from "@/lib/utils";
import type { IncomingPurchaseOrder } from "@/lib/types";

/**
 * Terima Barang untuk kasir/staf ber-izin: daftar kiriman supplier yang ditunggu
 * di outlet aktif, tanpa harga beli. Stok bertambah saat penerimaan disimpan.
 */
export default function ReceivingPage() {
  const router = useRouter();
  const permissions = usePermissions();
  const outlet = useActiveOutlet();
  const [orders, setOrders] = useState<IncomingPurchaseOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [receiving, setReceiving] = useState<IncomingPurchaseOrder | null>(null);

  const user = getUser();
  const isManager = !!user && MANAGEMENT_ROLES.includes(user.role);
  const allowed = isManager || !!permissions?.includes(PERMISSIONS.RECEIVE_PURCHASE);

  useEffect(() => {
    if (permissions !== null && !allowed) router.replace("/transactions");
  }, [permissions, allowed, router]);

  const load = useCallback(async () => {
    if (!outlet) return;
    setError(null);
    try {
      setOrders(await apiClient.get<IncomingPurchaseOrder[]>(`/procurement/incoming?outlet_id=${outlet.id}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat kiriman yang ditunggu.");
    }
  }, [outlet]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  if (!allowed) return null;

  return (
    <Page width="full">
      <PageHeader
        title="Terima Barang"
        description={`Kiriman supplier yang ditunggu${outlet ? ` di ${outlet.name}` : ""} — stok bertambah saat dicatat`}
        action={
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Muat ulang
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {orders === null ? (
        !error && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
            <SkeletonCard rows={4} />
            <SkeletonCard rows={4} />
          </div>
        )
      ) : orders.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="Tidak ada kiriman yang ditunggu"
          description="Pesanan ke supplier yang sudah dikirim akan muncul di sini. Hubungi pemilik atau manajer bila barang datang tapi tidak ada di daftar."
        />
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {orders.map((order) => {
            const open = order.items.filter((l) => lineRemaining(l) > 0);
            const days = waitingDays(order);
            return (
              <li key={order.id} className="flex flex-col rounded-2xl border border-border bg-card">
                <div className="flex items-start justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold">{order.supplier?.name ?? "Tanpa supplier"}</p>
                    <p className="text-xs text-muted-foreground">
                      {order.po_number}
                      {days !== null && (
                        <span className={cn(days >= 7 && "text-warning")}>
                          {" "}
                          · {days === 0 ? "dipesan hari ini" : `dipesan ${days} hari lalu`}
                        </span>
                      )}
                    </p>
                  </div>
                  <Badge variant={PO_STATUS[order.status].variant}>{PO_STATUS[order.status].label}</Badge>
                </div>
                <ul className="flex-1 divide-y divide-border border-t border-border text-sm">
                  {open.slice(0, 5).map((line) => (
                    <li key={line.id} className="flex justify-between gap-3 px-4 py-2">
                      <span className="min-w-0 truncate">{lineName(line)}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {Number(line.quantity_received) > 0 ? "sisa " : ""}
                        {formatQuantity(lineRemaining(line))} {lineUnit(line)}
                      </span>
                    </li>
                  ))}
                  {open.length > 5 && (
                    <li className="px-4 py-2 text-xs text-muted-foreground">+{open.length - 5} barang lainnya</li>
                  )}
                </ul>
                {order.notes && (
                  <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">Catatan: {order.notes}</p>
                )}
                <div className="border-t border-border p-3">
                  <Button className="w-full" onClick={() => setReceiving(order)}>
                    <PackageCheck className="h-4 w-4" /> Terima barang
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {receiving && (
        <ReceiveModal order={receiving} onSaved={() => void load()} onClose={() => setReceiving(null)} />
      )}
    </Page>
  );
}
