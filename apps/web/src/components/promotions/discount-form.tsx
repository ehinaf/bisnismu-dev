"use client";

import { useState } from "react";
import { FormDisclosure } from "@/components/catalog/form-disclosure";
import { CheckList } from "@/components/promotions/check-list";
import { describeDiscount, type DiscountTargets } from "@/components/promotions/discount-card";
import { ExampleBox, PromoFormModal } from "@/components/promotions/form-modal";
import { PromoCard } from "@/components/promotions/promo-card";
import {
  emptyValue,
  FieldError,
  PeriodFields,
  QuickChip,
  readValue,
  toValueForm,
  ValueFields,
  type DiscountValue,
} from "@/components/promotions/value-fields";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import {
  dateRangeLabel,
  daysText,
  discountAmount,
  discountLabel,
  hoursText,
  scheduleWait,
  toBusinessDate,
  todayInZone,
  WEEKDAYS,
  type PromoStatus,
} from "@/lib/promotions";
import { toast } from "@/lib/stores/toast-store";
import type { Discount, DiscountConditions, DiscountScope } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface DiscountFormState extends DiscountValue {
  id: string | null;
  is_active: boolean;
  name: string;
  scope: DiscountScope;
  category_ids: string[];
  item_ids: string[];
  min_amount: number;
  days: number[];
  hour_start: string;
  hour_end: string;
  start: string;
  end: string;
}

export const emptyDiscountForm = (): DiscountFormState => ({
  ...emptyValue(),
  id: null,
  is_active: true,
  name: "",
  scope: "all_items",
  category_ids: [],
  item_ids: [],
  min_amount: 0,
  days: [],
  hour_start: "",
  hour_end: "",
  start: "",
  end: "",
});

export function discountToForm(d: Discount, targets: DiscountTargets, timeZone: string): DiscountFormState {
  const c = d.conditions ?? {};
  return {
    ...toValueForm(d.discount_type, d.value),
    id: d.id,
    is_active: d.is_active,
    name: d.name,
    scope: d.scope,
    // Kategori/produk yang sudah dihapus dibuang supaya promo bisa disimpan ulang.
    category_ids: (c.category_ids ?? []).filter((id) => targets.categories.some((x) => x.id === id)),
    item_ids: (c.item_ids ?? []).filter((id) => targets.items.some((x) => x.id === id)),
    min_amount: c.min_amount ?? 0,
    days: c.days_of_week ?? [],
    hour_start: c.hour_start ?? "",
    hour_end: c.hour_end ?? "",
    start: toBusinessDate(d.start_date, timeZone),
    end: toBusinessDate(d.end_date, timeZone),
  };
}

const toConditions = (form: DiscountFormState): DiscountConditions => ({
  ...(form.days.length > 0 && { days_of_week: form.days }),
  ...(form.hour_start && { hour_start: form.hour_start }),
  ...(form.hour_end && { hour_end: form.hour_end }),
  ...(form.scope === "category" && { category_ids: form.category_ids }),
  ...(form.scope === "specific_items" && { item_ids: form.item_ids }),
  ...(form.scope === "min_purchase" && { min_amount: form.min_amount }),
});

type Errors = Partial<Record<"name" | "value" | "target" | "hours" | "period", string>>;

function validate(form: DiscountFormState): Errors {
  const errors: Errors = {};
  if (!form.name.trim()) errors.name = "Nama promo wajib diisi.";
  const parsed = readValue(form);
  if ("error" in parsed) errors.value = parsed.error;
  if (form.scope === "category" && form.category_ids.length === 0) errors.target = "Pilih minimal satu kategori.";
  if (form.scope === "specific_items" && form.item_ids.length === 0) errors.target = "Pilih minimal satu produk.";
  if (form.scope === "min_purchase" && form.min_amount <= 0) errors.target = "Isi minimal belanja.";
  if (form.hour_start && form.hour_end && form.hour_end <= form.hour_start) {
    errors.hours = "Jam selesai harus setelah jam mulai.";
  }
  if (form.start && form.end && form.end < form.start) errors.period = "Tanggal akhir tidak boleh sebelum tanggal mulai.";
  return errors;
}

/** Status yang akan dimiliki promo bila isian ini disimpan. */
function draftStatus(form: DiscountFormState, timeZone: string): PromoStatus {
  if (!form.is_active) return "inactive";
  const today = todayInZone(timeZone);
  if (form.end && form.end < today) return "ended";
  if (form.start && form.start > today) return "scheduled";
  return scheduleWait(toConditions(form), timeZone) ? "idle" : "active";
}

const SCOPES: Array<{ value: DiscountScope; label: string; hint: string }> = [
  { value: "all_items", label: "Semua produk", hint: "Seluruh belanja dipotong" },
  { value: "min_purchase", label: "Belanja minimal", hint: "Dipotong bila belanja cukup besar" },
  { value: "category", label: "Kategori tertentu", hint: "Hanya produk di kategori itu" },
  { value: "specific_items", label: "Produk tertentu", hint: "Hanya produk yang dipilih" },
];

const DAY_PRESETS = [
  { label: "Setiap hari", days: [] as number[] },
  { label: "Senin–Jumat", days: [1, 2, 3, 4, 5] },
  { label: "Akhir pekan", days: [6, 0] },
];

export function DiscountFormModal({
  initial,
  timeZone,
  targets,
  otherLive,
  onClose,
  onSaved,
}: {
  initial: DiscountFormState;
  timeZone: string;
  targets: DiscountTargets;
  /** Jumlah promo lain yang sedang berlaku (untuk catatan penggabungan). */
  otherLive: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [timeOpen, setTimeOpen] = useState(
    !!(initial.start || initial.end || initial.days.length || initial.hour_start || initial.hour_end),
  );

  // Mengubah isian menghapus pesan kesalahan kolom itu.
  function patch(next: Partial<DiscountFormState>, ...clear: Array<keyof Errors>) {
    setForm((f) => ({ ...f, ...next }));
    if (clear.length) setErrors((e) => ({ ...e, ...Object.fromEntries(clear.map((k) => [k, undefined])) }));
  }

  async function save() {
    const parsed = readValue(form);
    if ("error" in parsed) return;
    const body = {
      name: form.name.trim(),
      discount_type: form.discount_type,
      value: parsed.value,
      scope: form.scope,
      conditions: toConditions(form),
      start_date: form.start || null,
      end_date: form.end || null,
    };
    setSaving(true);
    setSaveError(null);
    try {
      if (form.id) await apiClient.patch(`/promotion/discounts/${form.id}`, body);
      else await apiClient.post("/promotion/discounts", body);
      toast.success(form.id ? "Promo diperbarui." : "Promo dibuat.");
      onSaved();
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : "Gagal menyimpan promo.");
      setSaving(false);
    }
  }

  function submit() {
    const found = validate(form);
    setErrors(found);
    if (found.hours || found.period) setTimeOpen(true);
    if (Object.keys(found).length > 0) return false;
    void save();
    return true;
  }

  const parsed = readValue(form);
  const valid = "value" in parsed;
  const conditions = toConditions(form);
  const timeSummary = [
    [daysText(form.days), hoursText(form.hour_start || undefined, form.hour_end || undefined)].filter(Boolean).join(" · "),
    form.start || form.end ? dateRangeLabel(form.start, form.end) : "",
  ]
    .filter(Boolean)
    .join(" · ");

  // Contoh: belanja Rp 100.000 (atau lebih besar bila syarat/potongannya melebihi itu).
  const min = form.scope === "min_purchase" ? form.min_amount : 0;
  let base = Math.max(100_000, min);
  if (form.discount_type === "fixed_amount" && form.amount >= base) base = form.amount * 2;
  const warnings: string[] = [];
  if (valid && form.discount_type === "percentage" && parsed.value === 100) {
    warnings.push("Potongan 100% membuat belanja yang kena promo jadi gratis.");
  }
  if (form.discount_type === "fixed_amount" && min > 0 && form.amount >= min) {
    warnings.push("Potongan sama atau lebih besar dari minimal belanja — pembeli bisa membayar Rp 0.");
  }
  if (form.end && form.end < todayInZone(timeZone)) warnings.push("Tanggal akhir sudah lewat — promo tidak akan berlaku.");

  return (
    <PromoFormModal
      title={form.id ? "Ubah Promo" : "Promo Baru"}
      description="Dipotong otomatis di kasir tanpa perlu kode"
      dirty={JSON.stringify(form) !== JSON.stringify(initial)}
      saving={saving}
      error={saveError}
      submitLabel={form.id ? "Simpan" : "Buat promo"}
      onClose={onClose}
      onSubmit={submit}
      preview={
        <>
          <PromoCard
            data={{
              title: form.name.trim() || "Nama promo",
              value: valid ? discountLabel(form.discount_type, parsed.value) : "—",
              facts: describeDiscount(
                { scope: form.scope, conditions, period: dateRangeLabel(form.start, form.end) },
                targets,
              ),
              status: draftStatus(form, timeZone),
              statusLabel: draftStatus(form, timeZone) === "active" ? "Berlaku sekarang" : undefined,
            }}
          />
          <ExampleBox
            baseLabel={
              form.scope === "category" || form.scope === "specific_items" ? "Belanja produk terpilih" : "Belanja"
            }
            base={base}
            amount={valid ? discountAmount(form.discount_type, parsed.value, base) : null}
            note={min > 0 ? `Belanja di bawah ${formatCurrency(min)} tidak dipotong.` : null}
            warnings={warnings}
          />
          {otherLive > 0 && (
            <p className="text-xs text-muted-foreground">
              Saat ini ada {otherLive} promo lain yang berlaku — potongannya digabung, yang dibuat lebih dulu dihitung
              lebih dulu.
            </p>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-1.5" data-invalid={errors.name ? true : undefined}>
        <Label htmlFor="promo-name">Nama promo</Label>
        <Input
          id="promo-name"
          autoFocus={!initial.id}
          maxLength={100}
          placeholder="mis. Jumat Berkah"
          aria-invalid={!!errors.name}
          value={form.name}
          onChange={(e) => patch({ name: e.target.value }, "name")}
        />
        <FieldError message={errors.name} />
        <p className="text-xs text-muted-foreground">Nama ini tampil di kasir dan di struk.</p>
      </div>

      <ValueFields idPrefix="promo" form={form} error={errors.value} onChange={(value) => patch(value, "value")} />

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Berlaku untuk</p>
        <ChoiceCards
          name="promo-scope"
          label="Berlaku untuk"
          value={form.scope}
          options={SCOPES}
          onChange={(scope) => patch({ scope }, "target")}
        />
        {form.scope === "category" && (
          <CheckList
            label="kategori"
            options={targets.categories}
            selected={form.category_ids}
            error={errors.target}
            onChange={(category_ids) => patch({ category_ids }, "target")}
          />
        )}
        {form.scope === "specific_items" && (
          <CheckList
            label="produk"
            options={targets.items}
            selected={form.item_ids}
            error={errors.target}
            onChange={(item_ids) => patch({ item_ids }, "target")}
          />
        )}
        {form.scope === "min_purchase" && (
          <div className="flex flex-col gap-1.5" data-invalid={errors.target ? true : undefined}>
            <Label htmlFor="promo-min">Minimal belanja (Rp)</Label>
            <MoneyInput
              id="promo-min"
              placeholder="mis. 50.000"
              aria-invalid={!!errors.target}
              value={form.min_amount}
              onValueChange={(min_amount) => patch({ min_amount }, "target")}
            />
            <FieldError message={errors.target} />
          </div>
        )}
      </div>

      <FormDisclosure
        title="Hanya di waktu tertentu?"
        hint="Batasi tanggal, hari, atau jam. Bila dibiarkan, promo berlaku terus."
        summary={timeSummary || null}
        open={timeOpen}
        onToggle={() => setTimeOpen((v) => !v)}
      >
        <div className="flex flex-col gap-5">
          <PeriodFields
            idPrefix="promo"
            start={form.start}
            end={form.end}
            today={todayInZone(timeZone)}
            error={errors.period}
            onChange={(start, end) => patch({ start, end }, "period")}
          />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Hari</legend>
            <div className="flex flex-wrap gap-1.5">
              {DAY_PRESETS.map((p) => (
                <QuickChip
                  key={p.label}
                  active={[...form.days].sort().join() === [...p.days].sort().join()}
                  onClick={() => patch({ days: p.days })}
                >
                  {p.label}
                </QuickChip>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {WEEKDAYS.map((day) => {
                const on = form.days.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    aria-pressed={on}
                    aria-label={day.name}
                    onClick={() =>
                      patch({ days: on ? form.days.filter((v) => v !== day.value) : [...form.days, day.value] })
                    }
                    className={cn(
                      "h-10 min-w-0 rounded-lg border text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      on
                        ? "border-primary bg-primary text-primary-foreground font-semibold"
                        : "border-border text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div className="flex flex-col gap-1.5" data-invalid={errors.hours ? true : undefined}>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="promo-hour-start">Dari jam</Label>
                <Input
                  id="promo-hour-start"
                  type="time"
                  value={form.hour_start}
                  onChange={(e) => patch({ hour_start: e.target.value }, "hours")}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="promo-hour-end">Sampai jam</Label>
                <Input
                  id="promo-hour-end"
                  type="time"
                  aria-invalid={!!errors.hours}
                  value={form.hour_end}
                  onChange={(e) => patch({ hour_end: e.target.value }, "hours")}
                />
              </div>
            </div>
            <FieldError message={errors.hours} />
          </div>
        </div>
      </FormDisclosure>
    </PromoFormModal>
  );
}
