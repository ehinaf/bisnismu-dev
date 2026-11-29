"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Ticket } from "lucide-react";
import { PromoList, PromoListSkeleton, type PromoRow } from "@/components/promotions/promo-list";
import { emptyValue, PeriodFields, readValue, toValueForm, ValueFields, type DiscountValue } from "@/components/promotions/value-fields";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { discountLabel, periodLabel, promoStatus, toBusinessDate } from "@/lib/promotions";
import { toast } from "@/lib/stores/toast-store";
import type { Voucher } from "@/lib/types";

interface FormState extends DiscountValue {
  id: string | null;
  code: string;
  min_purchase: number;
  max_discount: number;
  usage_limit: string;
  per_customer_limit: string;
  start: string;
  end: string;
}

const emptyForm = (): FormState => ({
  ...emptyValue(),
  id: null,
  code: "",
  min_purchase: 0,
  max_discount: 0,
  usage_limit: "",
  per_customer_limit: "1",
  start: "",
  end: "",
});

const digits = (text: string) => text.replace(/\D/g, "").slice(0, 7);

export function VouchersPanel({ timeZone }: { timeZone: string }) {
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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

  function openCreate() {
    setFormError(null);
    setForm(emptyForm());
  }

  function openEdit(v: Voucher) {
    setFormError(null);
    setForm({
      ...toValueForm(v.discount_type, v.value),
      id: v.id,
      code: v.code,
      min_purchase: Number(v.min_purchase),
      max_discount: Number(v.max_discount ?? 0),
      usage_limit: v.usage_limit === null ? "" : String(v.usage_limit),
      per_customer_limit: v.per_customer_limit > 0 ? String(v.per_customer_limit) : "",
      start: toBusinessDate(v.start_date, timeZone),
      end: toBusinessDate(v.end_date, timeZone),
    });
  }

  async function handleSubmit() {
    if (!form) return;
    setFormError(null);
    const code = form.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]+$/.test(code)) return setFormError("Kode voucher hanya boleh huruf, angka, - dan _ (tanpa spasi).");
    const parsed = readValue(form);
    if ("error" in parsed) return setFormError(parsed.error);
    if (form.usage_limit !== "" && Number(form.usage_limit) < 1) {
      return setFormError("Kuota pemakaian minimal 1, atau kosongkan bila tanpa batas.");
    }
    if (form.start && form.end && form.end < form.start) return setFormError("Tanggal akhir tidak boleh sebelum tanggal mulai.");

    const body = {
      discount_type: form.discount_type,
      value: parsed.value,
      min_purchase: form.min_purchase,
      max_discount: form.discount_type === "percentage" && form.max_discount > 0 ? form.max_discount : null,
      usage_limit: form.usage_limit === "" ? null : Number(form.usage_limit),
      per_customer_limit: Number(form.per_customer_limit || 0),
      start_date: form.start || null,
      end_date: form.end || null,
    };

    setSaving(true);
    try {
      if (form.id) await apiClient.patch(`/promotion/vouchers/${form.id}`, body);
      else await apiClient.post("/promotion/vouchers", { ...body, code });
      toast.success(form.id ? "Voucher diperbarui." : `Voucher ${code} dibuat.`);
      setForm(null);
      void load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Gagal menyimpan voucher.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(v: Voucher) {
    try {
      await apiClient.patch(`/promotion/vouchers/${v.id}`, { is_active: !v.is_active });
      toast.success(v.is_active ? `Voucher ${v.code} dinonaktifkan.` : `Voucher ${v.code} diaktifkan.`);
      void load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mengubah voucher.");
    }
  }

  const rows: PromoRow[] = vouchers.map((v) => ({
    id: v.id,
    title: v.code,
    value: discountLabel(v.discount_type, v.value),
    details: [
      Number(v.min_purchase) > 0 ? `Min. belanja ${formatCurrency(v.min_purchase)}` : "Tanpa minimal belanja",
      v.max_discount ? `Maks. potongan ${formatCurrency(v.max_discount)}` : null,
      v.per_customer_limit > 0 ? `${v.per_customer_limit}× per pelanggan` : null,
      periodLabel(v.start_date, v.end_date, timeZone),
    ].filter((line): line is string => !!line),
    status: promoStatus(v),
    usage: { used: v.usage_count, limit: v.usage_limit },
    onOpen: () => openEdit(v),
    actions: [
      { label: "Ubah", onSelect: () => openEdit(v) },
      { label: v.is_active ? "Nonaktifkan" : "Aktifkan", onSelect: () => void toggleActive(v) },
    ],
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          Kode yang dimasukkan kasir (F5). Potongannya dihitung setelah promo otomatis. Voucher tidak bisa dihapus, hanya dinonaktifkan.
        </p>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" /> Voucher Baru
        </Button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <PromoListSkeleton label="Memuat voucher" />
      ) : rows.length > 0 ? (
        <PromoList rows={rows} noun="voucher" />
      ) : (
        !error && (
          <EmptyState
            icon={Ticket}
            title="Belum ada voucher"
            description="Buat kode seperti HEMAT10 untuk dibagikan ke pelanggan."
            action={
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4" /> Voucher Baru
              </Button>
            }
          />
        )
      )}

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.id ? `Ubah Voucher ${form.code}` : "Voucher Baru"}
        className="sm:max-w-lg"
      >
        {form && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmit();
            }}
          >
            {!form.id && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="voucher-new-code">Kode voucher</Label>
                <Input
                  id="voucher-new-code"
                  autoFocus
                  maxLength={30}
                  autoComplete="off"
                  placeholder="mis. HEMAT10"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                />
                <p className="text-xs text-muted-foreground">Kode tidak bisa diubah setelah disimpan.</p>
              </div>
            )}
            <ValueFields idPrefix="voucher" form={form} onChange={(value) => setForm({ ...form, ...value })} />
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="voucher-min">Minimal belanja (Rp)</Label>
                <MoneyInput id="voucher-min" placeholder="Tanpa minimal" value={form.min_purchase} onValueChange={(min_purchase) => setForm({ ...form, min_purchase })} />
              </div>
              {form.discount_type === "percentage" && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="voucher-max">Maksimal potongan (Rp)</Label>
                  <MoneyInput id="voucher-max" placeholder="Tanpa batas" value={form.max_discount} onValueChange={(max_discount) => setForm({ ...form, max_discount })} />
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="voucher-limit">Kuota total</Label>
                <Input id="voucher-limit" inputMode="numeric" placeholder="Tanpa batas" value={form.usage_limit} onChange={(e) => setForm({ ...form, usage_limit: digits(e.target.value) })} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="voucher-per-customer">Per pelanggan</Label>
                <Input id="voucher-per-customer" inputMode="numeric" placeholder="Tanpa batas" value={form.per_customer_limit} onChange={(e) => setForm({ ...form, per_customer_limit: digits(e.target.value) })} />
              </div>
            </div>
            <p className="-mt-2 text-xs text-muted-foreground">
              Batas per pelanggan hanya diperiksa bila kasir memilih pelanggan pada transaksi.
            </p>
            <PeriodFields idPrefix="voucher" start={form.start} end={form.end} onChange={(start, end) => setForm({ ...form, start, end })} />
            {formError && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{formError}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setForm(null)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
