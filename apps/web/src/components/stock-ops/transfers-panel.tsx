"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, ArrowRight, Plus, SearchX } from "lucide-react";
import { TransferFormModal } from "@/components/stock-ops/transfer-form-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { SearchInput } from "@/components/ui/search-input";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatQuantity } from "@/lib/stock";
import { shortDate, TRANSFER_STATUS } from "@/lib/stock-ops";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import type { ItemDetail, Outlet, StockTransfer, StockTransferStatus } from "@/lib/types";

type Filter = "all" | StockTransferStatus;
type Action = "send" | "receive" | "cancel";

export const CARD_GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,24rem),1fr))] items-start gap-3";

const SUCCESS: Record<Action, string> = {
  send: "Transfer dikirim dan stok outlet asal dikurangi.",
  receive: "Transfer diterima dan stok outlet tujuan ditambahkan.",
  cancel: "Transfer dibatalkan.",
};

function confirmCopy(transfer: StockTransfer, action: Action) {
  if (action === "send") {
    return {
      title: "Kirim transfer?",
      description: `Stok ${transfer.from_outlet.name} langsung berkurang untuk ${transfer.items.length} item.`,
      confirmLabel: "Kirim & kurangi stok",
      destructive: false,
    };
  }
  if (action === "receive") {
    return {
      title: "Terima barang?",
      description: `Pastikan barang sudah sampai. Stok ${transfer.to_outlet.name} akan bertambah.`,
      confirmLabel: "Terima & tambah stok",
      destructive: false,
    };
  }
  return {
    title: transfer.status === "sent" ? "Batalkan pengiriman?" : "Batalkan transfer?",
    description:
      transfer.status === "sent"
        ? `Stok ${transfer.transfer_number} akan kembali ke ${transfer.from_outlet.name}. Lakukan hanya bila barang tidak sampai ke tujuan.`
        : `Draf ${transfer.transfer_number} akan ditandai dibatalkan.`,
    confirmLabel: "Batalkan transfer",
    destructive: true,
  };
}

export function TransfersPanel() {
  const activeOutlet = useActiveOutlet();
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [items, setItems] = useState<ItemDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState<{ transfer: StockTransfer; action: Action } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [transferList, outletList, itemList] = await Promise.all([
        apiClient.get<StockTransfer[]>("/inventory/transfers"),
        apiClient.get<Outlet[]>("/tenant/outlets"),
        apiClient.get<ItemDetail[]>("/catalog/items"),
      ]);
      setTransfers(transferList);
      setOutlets(outletList.filter((o) => o.is_active));
      setItems(itemList.filter((i) => i.track_stock));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat transfer stok.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run() {
    if (!pending) return;
    setBusy(true);
    try {
      await apiClient.post(`/inventory/transfers/${pending.transfer.id}/${pending.action}`);
      toast.success(SUCCESS[pending.action]);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal memperbarui transfer.");
    } finally {
      setPending(null);
      setBusy(false);
      await load();
    }
  }

  const q = query.trim().toLowerCase();
  const visible = transfers.filter(
    (t) =>
      (filter === "all" || t.status === filter) &&
      (!q ||
        [t.transfer_number, t.from_outlet.name, t.to_outlet.name, ...t.items.map((l) => l.item.name)].some((v) =>
          v.toLowerCase().includes(q),
        )),
  );
  const newTransfer = (size?: "sm") => (
    <Button size={size} disabled={outlets.length < 2} onClick={() => setCreating(true)}>
      <Plus className="h-4 w-4" /> Transfer Baru
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          Pindahkan stok antar outlet: draf → dikirim (stok asal berkurang) → diterima (stok tujuan bertambah).
        </p>
        {newTransfer()}
      </div>
      {!loading && outlets.length < 2 && (
        <p className="rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
          Transfer butuh minimal dua outlet aktif. Tambahkan outlet di Pengaturan.
        </p>
      )}
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRegion label="Memuat transfer stok" className={CARD_GRID}>
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-48 rounded-2xl" />
          ))}
        </SkeletonRegion>
      ) : transfers.length === 0 ? (
        !error && (
          <EmptyState
            icon={ArrowLeftRight}
            title="Belum ada transfer"
            description="Pindahkan stok antar outlet saat diperlukan."
            action={outlets.length >= 2 ? newTransfer("sm") : undefined}
          />
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <SearchInput
              value={query}
              onChange={setQuery}
              label="Cari transfer"
              placeholder="Cari nomor, outlet, atau barang…"
              className="w-full xl:w-[26rem]"
            />
            <FilterChips
              label="Filter status"
              value={filter}
              onChange={setFilter}
              options={(["all", "draft", "sent", "received", "cancelled"] as const).map((value) => ({
                value,
                label: value === "all" ? "Semua" : TRANSFER_STATUS[value].label,
                count: value === "all" ? transfers.length : transfers.filter((t) => t.status === value).length,
              }))}
            />
          </div>
          {visible.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Tidak ada transfer yang cocok"
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setQuery("");
                    setFilter("all");
                  }}
                >
                  Reset filter
                </Button>
              }
            />
          ) : (
            <ul className={CARD_GRID}>
              {visible.map((t) => {
                const status = TRANSFER_STATUS[t.status];
                const incoming = t.to_outlet.id === activeOutlet?.id;
                return (
                  <li key={t.id} className="rounded-2xl border border-border bg-card">
                    <div className="flex items-start justify-between gap-3 p-4 pb-3">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-x-1.5 text-base font-semibold">
                          {t.from_outlet.name}
                          <ArrowRight aria-label="ke" className="h-4 w-4 text-muted-foreground" />
                          {t.to_outlet.name}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {t.transfer_number} · {shortDate(t.created_at)}
                          {t.status === "sent" && incoming && " · menuju outlet ini"}
                        </p>
                      </div>
                      <Badge variant={status.variant}>
                        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
                        {status.label}
                      </Badge>
                    </div>
                    <ul className="max-h-48 divide-y divide-border overflow-y-auto border-t border-border">
                      {t.items.map((line) => (
                        <li key={line.id} className="flex justify-between gap-3 px-4 py-2 text-sm">
                          <span className="min-w-0 truncate">
                            {line.item.name}
                            {line.variant ? ` · ${line.variant.name}` : ""}
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums">{formatQuantity(line.quantity)}</span>
                        </li>
                      ))}
                    </ul>
                    {(t.status === "draft" || t.status === "sent") && (
                      <div className="flex gap-2 border-t border-border p-3">
                        <Button
                          size="sm"
                          variant="outline"
                          className="rounded-lg text-destructive"
                          onClick={() => setPending({ transfer: t, action: "cancel" })}
                        >
                          Batalkan
                        </Button>
                        <Button
                          size="sm"
                          className="flex-1 rounded-lg"
                          onClick={() => setPending({ transfer: t, action: t.status === "draft" ? "send" : "receive" })}
                        >
                          {t.status === "draft" ? "Kirim & kurangi stok" : "Terima & tambah stok"}
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {creating && (
        <TransferFormModal
          outlets={outlets}
          items={items}
          defaultOutletId={activeOutlet?.id ?? ""}
          onSaved={() => void load()}
          onClose={() => setCreating(false)}
        />
      )}
      {pending && (
        <ConfirmDialog
          open
          {...confirmCopy(pending.transfer, pending.action)}
          busy={busy}
          onConfirm={() => void run()}
          onClose={() => setPending(null)}
        />
      )}
    </div>
  );
}
