"use client";

import { useCallback, useEffect, useState } from "react";
import { Percent, Plus } from "lucide-react";
import { CheckList } from "@/components/promotions/check-list";
import { PromoList, PromoListSkeleton, type PromoRow } from "@/components/promotions/promo-list";
import { emptyValue, PeriodFields, readValue, toValueForm, ValueFields, type DiscountValue } from "@/components/promotions/value-fields";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { discountLabel, periodLabel, promoStatus, toBusinessDate, WEEKDAYS } from "@/lib/promotions";
import { toast } from "@/lib/stores/toast-store";
import type { CatalogItem, Category, Discount, DiscountConditions, DiscountScope } from "@/lib/types";
import { cn } from "@/lib/utils";

interface FormState extends DiscountValue {
  id: string | null;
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

const emptyForm = (): FormState => ({
  ...emptyValue(),
  id: null,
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

export function DiscountsPanel({ timeZone }: { timeZone: string }) {
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Discount | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  function openCreate() {
    setFormError(null);
    setForm(emptyForm());
  }

  function openEdit(d: Discount) {
    const c = d.conditions ?? {};
    setFormError(null);
    setForm({
      ...toValueForm(d.discount_type, d.value),
      id: d.id,
      name: d.name,
      scope: d.scope,
      // Kategori/produk yang sudah dihapus dibuang supaya promo bisa disimpan ulang.
      category_ids: (c.category_ids ?? []).filter((id) => categories.some((x) => x.id === id)),
      item_ids: (c.item_ids ?? []).filter((id) => items.some((x) => x.id === id)),
      min_amount: c.min_amount ?? 0,
      days: c.days_of_week ?? [],
      hour_start: c.hour_start ?? "",
      hour_end: c.hour_end ?? "",
      start: toBusinessDate(d.start_date, timeZone),
      end: toBusinessDate(d.end_date, timeZone),
    });
  }

  async function handleSubmit() {
    if (!form) return;
    setFormError(null);
    if (!form.name.trim()) return setFormError("Nama promo wajib diisi.");
    const parsed = readValue(form);
    if ("error" in parsed) return setFormError(parsed.error);
    if (form.scope === "category" && form.category_ids.length === 0) return setFormError("Pilih minimal satu kategori.");
    if (form.scope === "specific_items" && form.item_ids.length === 0) return setFormError("Pilih minimal satu produk.");
    if (form.scope === "min_purchase" && form.min_amount <= 0) return setFormError("Isi minimal belanja.");
    if (form.hour_start && form.hour_end && form.hour_end <= form.hour_start) {
      return setFormError("Jam selesai harus setelah jam mulai.");
    }
    if (form.start && form.end && form.end < form.start) return setFormError("Tanggal akhir tidak boleh sebelum tanggal mulai.");

    const conditions: DiscountConditions = {
      ...(form.days.length > 0 && { days_of_week: form.days }),
      ...(form.hour_start && { hour_start: form.hour_start }),
      ...(form.hour_end && { hour_end: form.hour_end }),
      ...(form.scope === "category" && { category_ids: form.category_ids }),
      ...(form.scope === "specific_items" && { item_ids: form.item_ids }),
      ...(form.scope === "min_purchase" && { min_amount: form.min_amount }),
    };
    const body = {
      name: form.name.trim(),
      discount_type: form.discount_type,
      value: parsed.value,
      scope: form.scope,
      conditions,
      start_date: form.start || null,
      end_date: form.end || null,
    };

    setSaving(true);
    try {
      if (form.id) await apiClient.patch(`/promotion/discounts/${form.id}`, body);
      else await apiClient.post("/promotion/discounts", body);
      toast.success(form.id ? "Promo diperbarui." : "Promo dibuat.");
      setForm(null);
      void load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Gagal menyimpan promo.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(d: Discount) {
    try {
      await apiClient.patch(`/promotion/discounts/${d.id}`, { is_active: !d.is_active });
      toast.success(d.is_active ? `"${d.name}" dinonaktifkan.` : `"${d.name}" diaktifkan.`);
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

  function names(ids: string[] | undefined, source: Array<{ id: string; name: string }>) {
    const found = (ids ?? []).map((id) => source.find((x) => x.id === id)?.name).filter(Boolean);
    if (found.length === 0) return "(sudah dihapus)";
    return found.length > 2 ? `${found.slice(0, 2).join(", ")} +${found.length - 2}` : found.join(", ");
  }

  function describe(d: Discount) {
    const c = d.conditions ?? {};
    const target =
      d.scope === "category"
        ? `Kategori ${names(c.category_ids, categories)}`
        : d.scope === "specific_items"
          ? names(c.item_ids, items)
          : d.scope === "min_purchase"
            ? `Belanja min. ${formatCurrency(c.min_amount ?? 0)}`
            : "Semua produk";
    const days = c.days_of_week?.length
      ? WEEKDAYS.filter((w) => c.days_of_week?.includes(w.value)).map((w) => w.label).join(", ")
      : null;
    const hours = c.hour_start || c.hour_end ? `jam ${c.hour_start ?? "00:00"}–${c.hour_end ?? "23:59"}` : null;
    return [target, [days && `Hari ${days}`, hours].filter(Boolean).join(" · "), periodLabel(d.start_date, d.end_date, timeZone)].filter(
      (line): line is string => !!line,
    );
  }

  const rows: PromoRow[] = discounts.map((d) => ({
    id: d.id,
    title: d.name,
    value: discountLabel(d.discount_type, d.value),
    details: describe(d),
    status: promoStatus(d),
    onOpen: () => openEdit(d),
    actions: [
      { label: "Ubah", onSelect: () => openEdit(d) },
      { label: d.is_active ? "Nonaktifkan" : "Aktifkan", onSelect: () => void toggleActive(d) },
      { label: "Hapus", onSelect: () => setPendingDelete(d), destructive: true },
    ],
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          Dipotong otomatis di kasir. Bila beberapa promo berlaku bersamaan, semuanya digabung berurutan dari yang paling lama dibuat.
        </p>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" /> Promo Baru
        </Button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <PromoListSkeleton label="Memuat promo" />
      ) : rows.length > 0 ? (
        <PromoList rows={rows} noun="promo" />
      ) : (
        !error && (
          <EmptyState
            icon={Percent}
            title="Belum ada promo"
            description="Contoh: diskon 10% tiap Jumat sore, atau potongan Rp 5.000 untuk belanja minimal Rp 50.000."
            action={
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4" /> Promo Baru
              </Button>
            }
          />
        )
      )}

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.id ? "Ubah Promo" : "Promo Baru"}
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
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="promo-name">Nama promo</Label>
              <Input
                id="promo-name"
                autoFocus
                maxLength={100}
                placeholder="mis. Jumat Berkah"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">Nama ini tampil di struk.</p>
            </div>
            <ValueFields idPrefix="promo" form={form} onChange={(value) => setForm({ ...form, ...value })} />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="promo-scope">Berlaku untuk</Label>
              <Select id="promo-scope" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value as DiscountScope })}>
                <option value="all_items">Semua produk</option>
                <option value="category">Kategori tertentu</option>
                <option value="specific_items">Produk tertentu</option>
                <option value="min_purchase">Belanja minimal</option>
              </Select>
            </div>
            {form.scope === "category" && (
              <CheckList label="kategori" options={categories} selected={form.category_ids} onChange={(category_ids) => setForm({ ...form, category_ids })} />
            )}
            {form.scope === "specific_items" && (
              <CheckList label="produk" options={items} selected={form.item_ids} onChange={(item_ids) => setForm({ ...form, item_ids })} />
            )}
            {form.scope === "min_purchase" && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="promo-min">Minimal belanja (Rp)</Label>
                <MoneyInput id="promo-min" placeholder="0" value={form.min_amount} onValueChange={(min_amount) => setForm({ ...form, min_amount })} />
              </div>
            )}
            <PeriodFields idPrefix="promo" start={form.start} end={form.end} onChange={(start, end) => setForm({ ...form, start, end })} />
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-sm font-medium">Hari tertentu</legend>
              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAYS.map((day) => {
                  const on = form.days.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setForm({ ...form, days: on ? form.days.filter((v) => v !== day.value) : [...form.days, day.value] })}
                      className={cn(
                        "h-9 min-w-0 rounded-md border text-sm transition-colors",
                        on ? "border-primary bg-primary/10 font-medium text-primary" : "border-border text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">Tidak dipilih = setiap hari.</p>
            </fieldset>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="promo-hour-start">Dari jam</Label>
                <Input id="promo-hour-start" type="time" value={form.hour_start} onChange={(e) => setForm({ ...form, hour_start: e.target.value })} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="promo-hour-end">Sampai jam</Label>
                <Input id="promo-hour-end" type="time" value={form.hour_end} onChange={(e) => setForm({ ...form, hour_end: e.target.value })} />
              </div>
            </div>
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
