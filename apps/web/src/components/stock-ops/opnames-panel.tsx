"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardList, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, DataTableSkeleton, ResultCount, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { apiClient, ApiError } from "@/lib/api-client";
import { OPNAME_STATUS, opnameCounted, opnameDifferences, shortDate } from "@/lib/stock-ops";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import type { StockOpname } from "@/lib/types";

export function OpnamesPanel() {
  const outlet = useActiveOutlet();
  const router = useRouter();
  const [opnames, setOpnames] = useState<StockOpname[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!outlet) return;
    const request = ++latest.current;
    setError(null);
    try {
      const rows = await apiClient.get<StockOpname[]>(`/inventory/opnames?outlet_id=${outlet.id}`);
      if (request === latest.current) setOpnames(rows);
    } catch (err) {
      if (request === latest.current) setError(err instanceof ApiError ? err.message : "Gagal memuat stock opname.");
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [outlet]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  async function create() {
    if (!outlet) return;
    setBusy(true);
    try {
      const created = await apiClient.post<StockOpname>("/inventory/opnames", { outlet_id: outlet.id });
      router.push(`/stock/opname/${created.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal membuat stock opname.");
      setBusy(false);
    }
  }

  const newOpname = (size?: "sm") => (
    <Button size={size} disabled={!outlet || busy} onClick={() => void create()}>
      <Plus className="h-4 w-4" /> Opname Baru
    </Button>
  );
  const statusBadge = (o: StockOpname) => (
    <Badge variant={OPNAME_STATUS[o.status].variant}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {OPNAME_STATUS[o.status].label}
    </Badge>
  );

  const columns: Array<Column<StockOpname>> = [
    {
      key: "number",
      header: "Nomor",
      cell: (o) => (
        <span className="block">
          <span className="block whitespace-nowrap font-medium">{o.opname_number}</span>
          <span className="block text-xs text-muted-foreground">Dibuat {shortDate(o.created_at)}</span>
        </span>
      ),
    },
    { key: "status", header: "Status", cell: statusBadge },
    {
      key: "completed",
      header: "Selesai",
      from: "lg",
      cell: (o) => <span className="text-muted-foreground">{o.completed_at ? shortDate(o.completed_at) : "—"}</span>,
    },
    {
      key: "items",
      header: "Item",
      align: "right",
      cell: (o) => (o.status === "draft" ? `${opnameCounted(o)}/${o.items.length} dihitung` : o.items.length),
    },
    {
      key: "differences",
      header: "Selisih",
      align: "right",
      cell: (o) => {
        const count = opnameDifferences(o).length;
        return count ? (
          <span className="font-semibold text-warning">{count} item</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          Cocokkan stok fisik {outlet ? outlet.name : "outlet"} dengan catatan sistem. Stok baru berubah saat opname
          diselesaikan.
        </p>
        {newOpname()}
      </div>
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <DataTableSkeleton label="Memuat stock opname" rows={4} />
      ) : opnames.length === 0 ? (
        !error && (
          <EmptyState
            icon={ClipboardList}
            title="Belum ada stock opname"
            description="Mulai opname baru untuk membandingkan stok fisik dengan catatan sistem."
            action={newOpname("sm")}
          />
        )
      ) : (
        <DataTable
          label="Daftar stock opname"
          columns={columns}
          rows={opnames}
          rowKey={(o) => o.id}
          rowLabel={(o) => o.opname_number}
          onRowClick={(o) => router.push(`/stock/opname/${o.id}`)}
          mobile={(o) => (
            <span className="flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{o.opname_number}</span>
                <span className="block text-xs text-muted-foreground">
                  {shortDate(o.created_at)} ·{" "}
                  {o.status === "draft"
                    ? `${opnameCounted(o)}/${o.items.length} dihitung`
                    : `${opnameDifferences(o).length} selisih`}
                </span>
              </span>
              {statusBadge(o)}
            </span>
          )}
          footer={<ResultCount shown={opnames.length} total={opnames.length} noun="opname" />}
        />
      )}
    </div>
  );
}
