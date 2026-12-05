"use client";

import { useState } from "react";
import { Shuffle } from "lucide-react";
import { FormDisclosure } from "@/components/catalog/form-disclosure";
import { ExampleBox, PromoFormModal } from "@/components/promotions/form-modal";
import { PromoCard } from "@/components/promotions/promo-card";
import {
  emptyValue,
  FieldError,
  PeriodFields,
  readValue,
  toValueForm,
  ValueFields,
  type DiscountValue,
} from "@/components/promotions/value-fields";
import { describeVoucher } from "@/components/promotions/voucher-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import {
  dateRangeLabel,
  discountAmount,
  discountLabel,
  randomVoucherCode,
  toBusinessDate,
  todayInZone,
  type PromoStatus,
} from "@/lib/promotions";
import { toast } from "@/lib/stores/toast-store";
import type { Voucher } from "@/lib/types";

export interface VoucherFormState extends DiscountValue {
  id: string | null;
  is_active: boolean;
  usage_count: number;
  code: string;
  min_purchase: number;
  max_discount: number;
  usage_limit: string;
  per_customer_limit: string;
  start: string;
  end: string;
}

export const emptyVoucherForm = (): VoucherFormState => ({
  ...emptyValue(),
  id: null,
  is_active: true,
  usage_count: 0,
  code: "",
  min_purchase: 0,
  max_discount: 0,
  usage_limit: "",
  per_customer_limit: "1",
  start: "",
  end: "",
});

export function voucherToForm(v: Voucher, timeZone: string): VoucherFormState {
  return {
    ...toValueForm(v.discount_type, v.value),
    id: v.id,
    is_active: v.is_active,
    usage_count: v.usage_count,
    code: v.code,
    min_purchase: Number(v.min_purchase),
    max_discount: Number(v.max_discount ?? 0),
    usage_limit: v.usage_limit === null ? "" : String(v.usage_limit),
    per_customer_limit: v.per_customer_limit > 0 ? String(v.per_customer_limit) : "",
    start: toBusinessDate(v.start_date, timeZone),
    end: toBusinessDate(v.end_date, timeZone),
  };
}

type Errors = Partial<Record<"code" | "value" | "usage" | "period", string>>;

const digits = (text: string) => text.replace(/\D/g, "").slice(0, 7);

function validate(form: VoucherFormState): Errors {
  const errors: Errors = {};
  if (!form.id) {
    if (!form.code) errors.code = "Kode voucher wajib diisi.";
    else if (!/^[A-Z0-9_-]+$/.test(form.code)) errors.code = "Kode hanya boleh huruf, angka, - dan _.";
  }
  const parsed = readValue(form);
  if ("error" in parsed) errors.value = parsed.error;
  if (form.usage_limit !== "" && Number(form.usage_limit) < 1) {
    errors.usage = "Kuota total minimal 1, atau kosongkan bila tanpa batas.";
  }
  if (form.start && form.end && form.end < form.start) errors.period = "Tanggal akhir tidak boleh sebelum tanggal mulai.";
  return errors;
}

function draftStatus(form: VoucherFormState, timeZone: string): PromoStatus {
  if (!form.is_active) return "inactive";
  const today = todayInZone(timeZone);
  if (form.end && form.end < today) return "ended";
  if (form.usage_limit !== "" && form.usage_count >= Number(form.usage_limit)) return "exhausted";
  return form.start && form.start > today ? "scheduled" : "active";
}

export function VoucherFormModal({
  initial,
  timeZone,
  onClose,
  onSaved,
}: {
  initial: VoucherFormState;
  timeZone: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Voucher baru: batas pemakaian terbuka karena punya bawaan "1× per pelanggan".
  const [usageOpen, setUsageOpen] = useState(!initial.id || !!initial.usage_limit || !!initial.per_customer_limit);
  const [periodOpen, setPeriodOpen] = useState(!!(initial.start || initial.end));

  function patch(next: Partial<VoucherFormState>, ...clear: Array<keyof Errors>) {
    setForm((f) => ({ ...f, ...next }));
    if (clear.length) setErrors((e) => ({ ...e, ...Object.fromEntries(clear.map((k) => [k, undefined])) }));
  }

  async function save() {
    const parsed = readValue(form);
    if ("error" in parsed) return;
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
    setSaveError(null);
    try {
      if (form.id) await apiClient.patch(`/promotion/vouchers/${form.id}`, body);
      else await apiClient.post("/promotion/vouchers", { ...body, code: form.code });
      toast.success(form.id ? "Voucher diperbarui." : `Voucher ${form.code} dibuat.`);
      onSaved();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Gagal menyimpan voucher.";
      // 409 = kode sudah dipakai → tunjukkan di kolom kodenya.
      if (err instanceof ApiError && err.status === 409) setErrors({ code: message });
      else setSaveError(message);
      setSaving(false);
    }
  }

  function submit() {
    const found = validate(form);
    setErrors(found);
    if (found.usage) setUsageOpen(true);
    if (found.period) setPeriodOpen(true);
    if (Object.keys(found).length > 0) return false;
    void save();
    return true;
  }

  const parsed = readValue(form);
  const valid = "value" in parsed;
  const percent = form.discount_type === "percentage";
  const maxDiscount = percent ? form.max_discount : 0;

  let base = Math.max(100_000, form.min_purchase);
  if (!percent && form.amount >= base) base = form.amount * 2;
  const warnings: string[] = [];
  if (!percent && form.amount > 0 && form.amount >= form.min_purchase) {
    warnings.push(`Belanja sebesar ${formatCurrency(form.amount)} atau kurang jadi Rp 0 — pertimbangkan minimal belanja.`);
  }
  if (percent && valid && parsed.value === 100 && !form.max_discount) {
    warnings.push("Potongan 100% tanpa batas maksimal membuat belanja jadi gratis.");
  }
  if (form.usage_limit !== "" && form.usage_count > 0 && Number(form.usage_limit) <= form.usage_count) {
    warnings.push(`Sudah terpakai ${form.usage_count}× — dengan kuota ini voucher langsung habis.`);
  }
  if (form.end && form.end < todayInZone(timeZone)) warnings.push("Tanggal akhir sudah lewat — voucher tidak bisa dipakai.");

  const usageSummary = [
    form.usage_limit ? `${form.usage_limit}× total` : null,
    form.per_customer_limit ? `${form.per_customer_limit}× per pelanggan` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <PromoFormModal
      title={form.id ? `Ubah Voucher ${form.code}` : "Voucher Baru"}
      description="Berlaku bila kasir memasukkan kodenya"
      dirty={JSON.stringify(form) !== JSON.stringify(initial)}
      saving={saving}
      error={saveError}
      submitLabel={form.id ? "Simpan" : "Buat voucher"}
      onClose={onClose}
      onSubmit={submit}
      preview={
        <>
          <PromoCard
            data={{
              ...describeVoucher({
                discount_type: form.discount_type,
                min_purchase: form.min_purchase,
                max_discount: form.max_discount,
                per_customer_limit: Number(form.per_customer_limit || 0),
                period: dateRangeLabel(form.start, form.end),
              }),
              title: form.code || "KODE",
              isCode: true,
              value: valid ? discountLabel(form.discount_type, parsed.value) : "—",
              status: draftStatus(form, timeZone),
              usage: {
                used: form.usage_count,
                limit: form.usage_limit === "" ? null : Number(form.usage_limit),
              },
            }}
          />
          <ExampleBox
            baseLabel="Belanja"
            base={base}
            amount={valid ? discountAmount(form.discount_type, parsed.value, base, maxDiscount) : null}
            note={form.min_purchase > 0 ? `Belanja di bawah ${formatCurrency(form.min_purchase)} ditolak.` : null}
            warnings={warnings}
          />
          <p className="text-xs text-muted-foreground">Dihitung dari sisa belanja setelah promo otomatis.</p>
        </>
      }
    >
      {!form.id && (
        <div className="flex flex-col gap-1.5" data-invalid={errors.code ? true : undefined}>
          <Label htmlFor="voucher-new-code">Kode voucher</Label>
          <div className="flex gap-2">
            <Input
              id="voucher-new-code"
              autoFocus
              maxLength={30}
              autoComplete="off"
              spellCheck={false}
              placeholder="mis. HEMAT10"
              aria-invalid={!!errors.code}
              value={form.code}
              onChange={(e) => patch({ code: e.target.value.toUpperCase().replace(/\s/g, "") }, "code")}
              className="font-mono text-base uppercase tracking-wider placeholder:font-sans placeholder:normal-case placeholder:tracking-normal"
            />
            <Button type="button" variant="outline" onClick={() => patch({ code: randomVoucherCode() }, "code")}>
              <Shuffle className="h-4 w-4" /> Acak
            </Button>
          </div>
          <FieldError message={errors.code} />
          <p className="text-xs text-muted-foreground">
            Buat yang mudah disebut. Kode tidak bisa diubah setelah disimpan.
          </p>
        </div>
      )}

      <ValueFields idPrefix="voucher" form={form} error={errors.value} onChange={(value) => patch(value, "value")} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="voucher-min">Minimal belanja (Rp)</Label>
          <MoneyInput
            id="voucher-min"
            placeholder="Tanpa minimal"
            value={form.min_purchase}
            onValueChange={(min_purchase) => patch({ min_purchase })}
          />
        </div>
        {percent && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="voucher-max">Maksimal potongan (Rp)</Label>
            <MoneyInput
              id="voucher-max"
              placeholder="Tanpa batas"
              value={form.max_discount}
              onValueChange={(max_discount) => patch({ max_discount })}
            />
          </div>
        )}
      </div>

      <FormDisclosure
        title="Batasi jumlah pemakaian?"
        hint="Kuota total dan batas untuk tiap pelanggan."
        summary={usageSummary || null}
        open={usageOpen}
        onToggle={() => setUsageOpen((v) => !v)}
      >
        <div className="flex flex-col gap-2" data-invalid={errors.usage ? true : undefined}>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="voucher-limit">Kuota total</Label>
              <Input
                id="voucher-limit"
                inputMode="numeric"
                placeholder="Tanpa batas"
                aria-invalid={!!errors.usage}
                value={form.usage_limit}
                onChange={(e) => patch({ usage_limit: digits(e.target.value) }, "usage")}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="voucher-per-customer">Per pelanggan</Label>
              <Input
                id="voucher-per-customer"
                inputMode="numeric"
                placeholder="Tanpa batas"
                value={form.per_customer_limit}
                onChange={(e) => patch({ per_customer_limit: digits(e.target.value) })}
              />
            </div>
          </div>
          <FieldError message={errors.usage} />
          <p className="text-xs text-muted-foreground">
            Bila batas per pelanggan diisi, kasir harus memilih pelanggan sebelum voucher bisa dipakai. Kosongkan agar bisa dipakai tanpa pelanggan.
          </p>
        </div>
      </FormDisclosure>

      <FormDisclosure
        title="Batasi masa berlaku?"
        hint="Bila dibiarkan, voucher berlaku terus sampai dinonaktifkan."
        summary={form.start || form.end ? dateRangeLabel(form.start, form.end) : null}
        open={periodOpen}
        onToggle={() => setPeriodOpen((v) => !v)}
      >
        <PeriodFields
          idPrefix="voucher"
          start={form.start}
          end={form.end}
          today={todayInZone(timeZone)}
          error={errors.period}
          onChange={(start, end) => patch({ start, end }, "period")}
        />
      </FormDisclosure>
    </PromoFormModal>
  );
}
