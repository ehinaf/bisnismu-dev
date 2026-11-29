"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ClipboardList, Plus } from "lucide-react";
import { OpnameModal } from "@/components/stock-ops/opname-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, DataTableSkeleton, ResultCount, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { apiClient, ApiError } from "@/lib/api-client";
import { OPNAME_STATUS, opnameDifferences, shortDate } from "@/lib/stock-ops";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import type { StockOpname } from "@/lib/types";

type Action = "complete" | "cancel";

export function OpnamesPanel() {
  const outlet = useActiveOutlet();
  const [opnames, setOpnames] = useState<StockOpname[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [pending, setPending] = useState<{ opname: StockOpname; action: Action } | null>(null);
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
      toast.success("Stock opname dibuat dari stok saat ini.");
      await load();
      setOpenId(created.id);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal membuat stock opname.");
    } finally {
      setBusy(false);
    }
  }

  async function run() {
    if (!pending) return;
    setBusy(true);
    try {
      await apiClient.post(`/inventory/opnames/${pending.opname.id}/${pending.action}`);
      toast.success(pending.action === "complete" ? "Opname selesai; penyesuaian stok dicatat." : "Opname dibatalkan.");
      setOpenId(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal memproses stock opname.");
    } finally {
      setPending(null);
      setBusy(false);
      await load();
    }
  }

  const detail = opnames.find((o) => o.id === openId) ?? null;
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
    { key: "items", header: "Item", align: "right", cell: (o) => o.items.length },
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
          onRowClick={(o) => setOpenId(o.id)}
          mobile={(o) => (
            <span className="flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{o.opname_number}</span>
                <span className="block text-xs text-muted-foreground">
                  {shortDate(o.created_at)} · {opnameDifferences(o).length} selisih
                </span>
              </span>
              {statusBadge(o)}
            </span>
          )}
          footer={<ResultCount shown={opnames.length} total={opnames.length} noun="opname" />}
        />
      )}

      {detail && !pending && (
        <OpnameModal
          opname={detail}
          onSaved={() => void load()}
          onComplete={() => setPending({ opname: detail, action: "complete" })}
          onCancel={() => setPending({ opname: detail, action: "cancel" })}
          onClose={() => setOpenId(null)}
        />
      )}
      {pending && (
        <ConfirmDialog
          open
          title={pending.action === "complete" ? "Selesaikan opname?" : "Batalkan opname?"}
          description={
            pending.action === "complete"
              ? opnameDifferences(pending.opname).length
                ? `Stok ${opnameDifferences(pending.opname).length} item akan disesuaikan dengan hasil hitung.`
                : "Tidak ada selisih — stok tidak berubah."
              : "Hasil hitung di opname ini tidak akan dipakai."
          }
          confirmLabel={pending.action === "complete" ? "Selesaikan" : "Batalkan opname"}
          destructive={pending.action === "cancel"}
          busy={busy}
          onConfirm={() => void run()}
          onClose={() => setPending(null)}
        />
      )}
    </div>
  );
}
