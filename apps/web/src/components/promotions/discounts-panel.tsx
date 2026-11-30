"use client";

import { useCallback, useEffect, useState } from "react";
import { Percent, Plus } from "lucide-react";
import { discountCard } from "@/components/promotions/discount-card";
import { GivenTotal } from "@/components/promotions/given-total";
import {
  DiscountFormModal,
  discountToForm,
  emptyDiscountForm,
  type DiscountFormState,
} from "@/components/promotions/discount-form";
import { PromoList, PromoListSkeleton, type PromoRow } from "@/components/promotions/promo-list";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { apiClient, ApiError } from "@/lib/api-client";
import { usePromotionSummary } from "@/lib/hooks/use-promotion-summary";
import { promoStatus } from "@/lib/promotions";
import { toast } from "@/lib/stores/toast-store";
import type { CatalogItem, Category, Discount } from "@/lib/types";

const FILTERS = [
  { value: "all", label: "Semua" },
  { value: "active", label: "Berlaku sekarang" },
  { value: "idle", label: "Di luar jadwal" },
  { value: "scheduled", label: "Terjadwal" },
  { value: "off", label: "Tidak berlaku" },
] as const;

export function DiscountsPanel({ timeZone }: { timeZone: string }) {
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<DiscountFormState | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Discount | null>(null);
  const [deleting, setDeleting] = useState(false);
  const summary = usePromotionSummary("discounts");
  // Status "berlaku sekarang" bergantung jam — hitung ulang tiap menit.
  const [, setMinute] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setMinute((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [rows, cats, catalog] = await Promise.all([
        apiClient.get<Discount[]>("/promotion/discounts"),
        apiClient.get<Category[]>("/catalog/categories"),
        apiClient.get<CatalogItem[]>("/catalog/items"),
      ]);
      setDiscounts(rows);
      setCategories(cats);
      setItems(catalog);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat promo.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const targets = { categories, items };

  async function toggleActive(d: Discount) {
    try {
      await apiClient.patch(`/promotion/discounts/${d.id}`, { is_active: !d.is_active });
      if (d.is_active) toast.success(`"${d.name}" dinonaktifkan.`);
      else if (promoStatus({ ...d, is_active: true }) === "ended") {
        toast.info(`"${d.name}" diaktifkan, tetapi periodenya sudah lewat — ubah tanggalnya agar berlaku.`);
      } else toast.success(`"${d.name}" diaktifkan.`);
      void load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mengubah promo.");
    }
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/promotion/discounts/${pendingDelete.id}`);
      toast.success("Promo dihapus.");
      void load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menghapus promo.");
    } finally {
      setPendingDelete(null);
      setDeleting(false);
    }
  }

  const rows: PromoRow[] = discounts.map((d) => {
    const edit = () => setEditing(discountToForm(d, targets, timeZone));
    return {
      ...discountCard(d, targets, timeZone),
      given: summary?.of(d.id),
      id: d.id,
      onOpen: edit,
      actions: [
        { label: "Ubah", onSelect: edit },
        { label: d.is_active ? "Nonaktifkan" : "Aktifkan", onSelect: () => void toggleActive(d) },
        { label: "Hapus", onSelect: () => setPendingDelete(d), destructive: true },
      ],
    };
  });
  // Urutan server = urutan potongan digabung di kasir.
  const live = rows.filter((r) => r.status === "active");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-3xl text-sm" aria-live="polite">
          <p className="text-muted-foreground">Dipotong otomatis di kasir, tanpa kode.</p>
          {!loading && rows.length > 0 && (
            <p className="mt-0.5">
              {live.length === 0 ? (
                "Saat ini tidak ada promo yang berlaku."
              ) : live.length === 1 ? (
                <>
                  Berlaku sekarang: <span className="font-semibold">{live[0].title}</span>
                </>
              ) : (
                <>
                  {live.length} promo berlaku sekarang dan digabung berurutan:{" "}
                  <span className="font-semibold">{live.map((r) => r.title).join(" → ")}</span>
                </>
              )}
            </p>
          )}
        </div>
        <Button onClick={() => setEditing(emptyDiscountForm())}>
          <Plus className="h-4 w-4" /> Promo Baru
        </Button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {summary && rows.length > 0 && (
        <GivenTotal
          label="Total diskon dari promo otomatis"
          total={summary.total}
          note="Sepanjang waktu, termasuk promo yang sudah dihapus. Transaksi batal & refund penuh tidak dihitung."
        />
      )}

      {loading ? (
        <PromoListSkeleton label="Memuat promo" />
      ) : rows.length > 0 ? (
        <PromoList rows={rows} noun="promo" filters={FILTERS} />
      ) : (
        !error && (
          <EmptyState
            icon={Percent}
            title="Belum ada promo"
            description="Contoh: diskon 10% tiap Jumat sore, atau potongan Rp 5.000 untuk belanja minimal Rp 50.000."
            action={
              <Button size="sm" onClick={() => setEditing(emptyDiscountForm())}>
                <Plus className="h-4 w-4" /> Promo Baru
              </Button>
            }
          />
        )
      )}

      {editing && (
        <DiscountFormModal
          initial={editing}
          timeZone={timeZone}
          targets={targets}
          otherLive={discounts.filter((d, i) => d.id !== editing.id && rows[i].status === "active").length}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}

      <ConfirmDialog
        open={!!pendingDelete}
        title="Hapus promo?"
        description={`"${pendingDelete?.name ?? ""}" tidak akan berlaku lagi. Struk transaksi lama tetap mencantumkannya.`}
        confirmLabel="Hapus"
        destructive
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setPendingDelete(null)}
      />
    </div>
  );
}
