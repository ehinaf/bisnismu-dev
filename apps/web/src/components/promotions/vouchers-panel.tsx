"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, MessageCircle, Plus, Ticket } from "lucide-react";
import { GivenTotal } from "@/components/promotions/given-total";
import { PromoList, PromoListSkeleton, type PromoRow } from "@/components/promotions/promo-list";
import { voucherCard } from "@/components/promotions/voucher-card";
import {
  emptyVoucherForm,
  VoucherFormModal,
  voucherToForm,
  type VoucherFormState,
} from "@/components/promotions/voucher-form";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { apiClient, ApiError } from "@/lib/api-client";
import { copyText } from "@/lib/clipboard";
import { usePromotionSummary } from "@/lib/hooks/use-promotion-summary";
import { promoStatus, voucherShareText } from "@/lib/promotions";
import { toast } from "@/lib/stores/toast-store";
import type { Voucher } from "@/lib/types";
import { whatsAppLink } from "@/lib/whatsapp";

const FILTERS = [
  { value: "all", label: "Semua" },
  { value: "active", label: "Aktif" },
  { value: "scheduled", label: "Terjadwal" },
  { value: "off", label: "Tidak berlaku" },
] as const;

const FOOTER_BUTTON =
  "flex h-9 flex-1 items-center justify-center gap-2 rounded-lg text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function VouchersPanel({ timeZone, businessName }: { timeZone: string; businessName: string }) {
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<VoucherFormState | null>(null);
  const summary = usePromotionSummary("vouchers");

  const load = useCallback(async () => {
    setError(null);
    try {
      setVouchers(await apiClient.get<Voucher[]>("/promotion/vouchers"));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat voucher.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleActive(v: Voucher) {
    try {
      await apiClient.patch(`/promotion/vouchers/${v.id}`, { is_active: !v.is_active });
      const next = promoStatus({ ...v, is_active: true });
      if (v.is_active) toast.success(`Voucher ${v.code} dinonaktifkan.`);
      else if (next === "ended" || next === "exhausted") {
        toast.info(
          `Voucher ${v.code} diaktifkan, tetapi ${next === "ended" ? "periodenya sudah lewat" : "kuotanya habis"} — ubah dulu agar bisa dipakai.`,
        );
      } else toast.success(`Voucher ${v.code} diaktifkan.`);
      void load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mengubah voucher.");
    }
  }

  async function copyCode(code: string) {
    if (await copyText(code)) toast.success(`Kode ${code} disalin.`);
    else toast.error("Tidak bisa menyalin — salin manual kodenya.");
  }

  const rows: PromoRow[] = vouchers.map((v) => {
    const card = voucherCard(v, timeZone);
    const edit = () => setEditing(voucherToForm(v, timeZone));
    // Hanya voucher yang masih bisa dipakai yang layak dibagikan.
    const shareable = card.status === "active" || card.status === "scheduled";
    return {
      ...card,
      given: summary?.of(v.id),
      id: v.id,
      onOpen: edit,
      actions: [
        { label: "Ubah", onSelect: edit },
        { label: v.is_active ? "Nonaktifkan" : "Aktifkan", onSelect: () => void toggleActive(v) },
      ],
      footer: shareable ? (
        <>
          <button type="button" className={FOOTER_BUTTON} onClick={() => void copyCode(v.code)}>
            <Copy aria-hidden className="h-3.5 w-3.5" /> Salin kode
          </button>
          <a
            className={FOOTER_BUTTON}
            href={whatsAppLink(voucherShareText(v, businessName, timeZone))}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle aria-hidden className="h-3.5 w-3.5" /> Bagikan ke WhatsApp
          </a>
        </>
      ) : undefined,
    };
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 max-w-3xl text-sm text-muted-foreground">
          Kode yang disebut pelanggan lalu dimasukkan kasir (F5). Dipotong setelah promo otomatis. Voucher tidak bisa
          dihapus, hanya dinonaktifkan.
        </p>
        <Button onClick={() => setEditing(emptyVoucherForm())}>
          <Plus className="h-4 w-4" /> Voucher Baru
        </Button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {summary && rows.length > 0 && (
        <GivenTotal
          label="Total diskon dari voucher"
          total={summary.total}
          note="Sepanjang waktu. Transaksi batal & refund penuh tidak dihitung."
        />
      )}

      {loading ? (
        <PromoListSkeleton label="Memuat voucher" />
      ) : rows.length > 0 ? (
        <PromoList rows={rows} noun="voucher" filters={FILTERS} />
      ) : (
        !error && (
          <EmptyState
            icon={Ticket}
            title="Belum ada voucher"
            description="Buat kode seperti HEMAT10 untuk dibagikan ke pelanggan."
            action={
              <Button size="sm" onClick={() => setEditing(emptyVoucherForm())}>
                <Plus className="h-4 w-4" /> Voucher Baru
              </Button>
            }
          />
        )
      )}

      {editing && (
        <VoucherFormModal
          initial={editing}
          timeZone={timeZone}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </div>
  );
}
