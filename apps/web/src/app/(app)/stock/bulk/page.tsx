"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BulkAdjustForm } from "@/components/stock/bulk-adjust-form";
import { DataTableSkeleton } from "@/components/ui/data-table";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { apiClient, ApiError } from "@/lib/api-client";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import type { InventoryRow } from "@/lib/types";

// useSearchParams butuh batas Suspense saat halaman dirender statis.
export default function BulkAdjustPage() {
  return (
    <Suspense fallback={null}>
      <BulkAdjust />
    </Suspense>
  );
}

function BulkAdjust() {
  const ready = useManagementGuard();
  const outlet = useActiveOutlet();
  const router = useRouter();
  const params = useSearchParams();
  // Dibaca sekali; alamatnya dibersihkan sesudah form memakainya.
  const [preselected] = useState(() => params.get("rows")?.split(",").filter(Boolean) ?? []);
  // Disimpan bersama outletnya supaya form tidak pernah memakai stok outlet lain.
  const [stock, setStock] = useState<{ outletId: string; rows: InventoryRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!outlet) return;
    const request = ++latest.current;
    setError(null);
    try {
      const rows = await apiClient.get<InventoryRow[]>(`/inventory?outlet_id=${outlet.id}`);
      if (request === latest.current) setStock({ outletId: outlet.id, rows });
    } catch (err) {
      if (request === latest.current) setError(err instanceof ApiError ? err.message : "Gagal memuat stok.");
    }
  }, [outlet]);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  const loaded = !!outlet && stock?.outletId === outlet.id;

  useEffect(() => {
    if (loaded && params.has("rows")) router.replace("/stock/bulk", { scroll: false });
  }, [loaded, params, router]);

  if (!ready) return null;

  return (
    <Page width="full">
      <PageHeader
        title="Penyesuaian massal"
        description={`${outlet ? `${outlet.name} — ` : ""}banyak barang, satu alasan, disimpan sekaligus`}
        backHref="/stock"
        backLabel="Stok"
      />
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {loaded && stock ? (
        <BulkAdjustForm
          key={stock.outletId}
          rows={stock.rows}
          outletId={stock.outletId}
          preselected={preselected}
          onReload={() => void load()}
        />
      ) : (
        !error && <DataTableSkeleton label="Memuat stok" rows={5} />
      )}
    </Page>
  );
}
