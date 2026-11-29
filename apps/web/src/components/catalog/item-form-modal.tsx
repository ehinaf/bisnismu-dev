"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { Select } from "@/components/ui/select";
import { VariantsSection } from "@/components/catalog/variants-section";
import { PriceTiersSection } from "@/components/catalog/price-tiers-section";
import { ItemModifiersSection } from "@/components/catalog/item-modifiers-section";
import { RecipeCompositionSection } from "@/components/catalog/recipe-composition-section";
import { apiClient, ApiError } from "@/lib/api-client";
import { ITEM_TYPE_LABEL, marginOf, PRICING_TYPE_LABEL } from "@/lib/catalog";
import { formatCurrency, formatPercent } from "@/lib/format";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import type { Category, CommissionType, ItemDetail, ItemType, PricingType, Unit } from "@/lib/types";

const NEW_OPTION = "__new__";
const FORM_ID = "item-form";

interface FormState {
  id: string | null;
  name: string;
  category_id: string;
  unit_id: string;
  sku: string;
  barcode: string;
  base_price: number;
  cost_price: number;
  item_type: ItemType;
  pricing_type: PricingType;
  track_stock: boolean;
  use_recipe: boolean;
  commission_type: "" | CommissionType;
  commission_value: string;
  initial_stock: string;
}

function initialForm(item: ItemDetail | null): FormState {
  return {
    id: item?.id ?? null,
    name: item?.name ?? "",
    category_id: item?.category_id ?? "",
    unit_id: item?.unit_id ?? "",
    sku: item?.sku ?? "",
    barcode: item?.barcode ?? "",
    base_price: Number(item?.base_price ?? 0),
    cost_price: Number(item?.cost_price ?? 0),
    item_type: item?.item_type ?? "product",
    pricing_type: item?.pricing_type ?? "fixed",
    track_stock: item?.track_stock ?? true,
    use_recipe: item?.use_recipe ?? false,
    commission_type: item?.commission_type ?? "",
    commission_value: Number(item?.commission_value ?? 0) > 0 ? String(Number(item?.commission_value)) : "",
    initial_stock: "0",
  };
}

export function ItemFormModal({
  item,
  categories,
  units,
  onCategoryAdded,
  onUnitAdded,
  onSaved,
  onClose,
}: {
  /** null = produk baru. */
  item: ItemDetail | null;
  categories: Category[];
  units: Unit[];
  onCategoryAdded: (category: Category) => void;
  onUnitAdded: (unit: Unit) => void;
  onSaved: () => void;
  onClose: () => void;
}) {
  // Stok awal produk baru dicatat di outlet yang dipilih di topbar.
  const outlet = useActiveOutlet();
  const commissionEnabled = !!useBusinessSettings()?.enable_commission;
  const [form, setForm] = useState<FormState>(() => initialForm(item));
  const [newCategory, setNewCategory] = useState("");
  const [newUnit, setNewUnit] = useState({ name: "", symbol: "" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));
  const openPrice = form.pricing_type === "open";
  const margin = openPrice ? null : marginOf(form.base_price, form.cost_price);

  async function addCategory() {
    if (!newCategory.trim()) return;
    setError(null);
    try {
      const category = await apiClient.post<Category>("/catalog/categories", { name: newCategory.trim() });
      onCategoryAdded(category);
      set({ category_id: category.id });
      setNewCategory("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menambah kategori.");
    }
  }

  async function addUnit() {
    if (!newUnit.name.trim() || !newUnit.symbol.trim()) return setError("Isi nama dan simbol satuan.");
    setError(null);
    try {
      const unit = await apiClient.post<Unit>("/catalog/units", {
        name: newUnit.name.trim(),
        symbol: newUnit.symbol.trim(),
      });
      onUnitAdded(unit);
      set({ unit_id: unit.id });
      setNewUnit({ name: "", symbol: "" });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menambah satuan.");
    }
  }

  async function handleSubmit() {
    setError(null);
    if (!form.name.trim()) return setError("Nama produk wajib diisi.");
    if (!openPrice && form.base_price <= 0) return setError("Harga jual wajib diisi.");
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        category_id: form.category_id && form.category_id !== NEW_OPTION ? form.category_id : undefined,
        unit_id: form.unit_id && form.unit_id !== NEW_OPTION ? form.unit_id : undefined,
        sku: form.sku.trim() || undefined,
        barcode: form.barcode.trim() || undefined,
        base_price: form.base_price,
        cost_price: form.cost_price || undefined,
        item_type: form.item_type,
        pricing_type: form.pricing_type,
        track_stock: form.track_stock,
        use_recipe: form.item_type !== "bundle" && form.use_recipe,
        // Hanya dikirim saat fitur komisi aktif supaya aturan lama tidak terhapus diam-diam.
        ...(commissionEnabled
          ? {
              commission_type: form.commission_type || null,
              commission_value: form.commission_type ? Number(form.commission_value) || 0 : 0,
            }
          : {}),
      };

      if (form.id) {
        const saved = await apiClient.patch<ItemDetail>(`/catalog/items/${form.id}`, payload);
        toast.success(`${saved.name} disimpan.`);
        onSaved();
        onClose();
        return;
      }

      const created = await apiClient.post<ItemDetail>("/catalog/items", payload);
      // Form tetap terbuka dalam mode ubah supaya varian bisa langsung ditambahkan.
      // ID dipasang sebelum stok awal: bila pencatatan stok gagal, "Simpan"
      // berikutnya tidak membuat produk kembar.
      set({ id: created.id, initial_stock: "0" });
      onSaved();
      const initialStock = Number(form.initial_stock);
      if (form.track_stock && outlet && initialStock > 0) {
        try {
          await apiClient.post("/inventory/adjust", {
            outlet_id: outlet.id,
            item_id: created.id,
            new_quantity: initialStock,
            reason: "Stok awal saat produk dibuat",
          });
        } catch (err) {
          const reason = err instanceof ApiError ? err.message : "kesalahan jaringan";
          setError(`Produk dibuat, tetapi stok awal gagal dicatat (${reason}). Isi lewat menu Stok.`);
          return;
        }
      }
      toast.success(`${created.name} dibuat. Tambahkan varian bila ada ukuran/rasa.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan produk.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={form.id ? "Ubah Produk" : "Produk Baru"}
      description={form.id ? form.name : "Isi nama dan harga — sisanya bisa dilengkapi nanti"}
      className="sm:max-w-3xl"
      bodyClassName="flex flex-col overflow-hidden p-0"
    >
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
        <form
          id={FORM_ID}
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
        >
          <FormSection title="Informasi dasar">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="name">Nama produk</Label>
              <Input
                id="name"
                autoFocus={!item}
                maxLength={150}
                placeholder="mis. Es Teh Manis"
                value={form.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="item_type">Jenis item</Label>
              <Select
                id="item_type"
                value={form.item_type}
                onChange={(e) => {
                  const item_type = e.target.value as ItemType;
                  set({ item_type, use_recipe: item_type === "bundle" ? false : form.use_recipe });
                }}
              >
                {Object.entries(ITEM_TYPE_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="category">Kategori</Label>
              <Select id="category" value={form.category_id} onChange={(e) => set({ category_id: e.target.value })}>
                <option value="">Tanpa kategori</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                <option value={NEW_OPTION}>+ Kategori baru…</option>
              </Select>
              {form.category_id === NEW_OPTION && (
                <div className="flex gap-2">
                  <Input
                    aria-label="Nama kategori baru"
                    autoFocus
                    placeholder="Nama kategori"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void addCategory();
                      }
                    }}
                  />
                  <Button type="button" variant="outline" onClick={() => void addCategory()}>
                    Tambah
                  </Button>
                </div>
              )}
            </div>
          </FormSection>

          <FormSection title="Harga">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="pricing_type">Tipe harga</Label>
              <Select
                id="pricing_type"
                value={form.pricing_type}
                onChange={(e) => set({ pricing_type: e.target.value as PricingType })}
              >
                {Object.entries(PRICING_TYPE_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="base_price">Harga jual (Rp)</Label>
              <MoneyInput
                id="base_price"
                value={openPrice ? 0 : form.base_price}
                onValueChange={(base_price) => set({ base_price })}
                disabled={openPrice}
                placeholder={openPrice ? "Diinput kasir saat jual" : "0"}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cost_price">Harga modal / HPP (Rp)</Label>
              <MoneyInput
                id="cost_price"
                placeholder="0"
                value={form.cost_price}
                onValueChange={(cost_price) => set({ cost_price })}
              />
            </div>
            <p className="-mt-2 text-xs text-muted-foreground sm:col-span-2">
              {margin ? (
                <>
                  Untung per unit{" "}
                  <span className={margin.profit < 0 ? "font-semibold text-destructive" : "font-semibold text-success"}>
                    {formatCurrency(margin.profit)}
                  </span>{" "}
                  · margin {formatPercent(margin.percent)}
                </>
              ) : (
                "Isi HPP supaya laba di Laporan dihitung benar."
              )}
            </p>
          </FormSection>

          <FormSection title="Kode & satuan">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sku">SKU</Label>
              <Input id="sku" maxLength={60} value={form.sku} onChange={(e) => set({ sku: e.target.value })} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="barcode">Barcode</Label>
              <Input
                id="barcode"
                maxLength={60}
                placeholder="Scan atau ketik"
                value={form.barcode}
                onChange={(e) => set({ barcode: e.target.value })}
                // Scanner menutup kode dengan Enter — jangan langsung menyimpan form.
                onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
              />
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="unit">Satuan</Label>
              <Select id="unit" value={form.unit_id} onChange={(e) => set({ unit_id: e.target.value })}>
                <option value="">Tanpa satuan</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.symbol})
                  </option>
                ))}
                <option value={NEW_OPTION}>+ Satuan baru…</option>
              </Select>
              {form.unit_id === NEW_OPTION && (
                <div className="flex gap-2">
                  <Input
                    aria-label="Nama satuan baru"
                    autoFocus
                    placeholder="Nama, mis. Kilogram"
                    value={newUnit.name}
                    onChange={(e) => setNewUnit((u) => ({ ...u, name: e.target.value }))}
                  />
                  <Input
                    aria-label="Simbol satuan"
                    placeholder="kg"
                    className="w-24"
                    value={newUnit.symbol}
                    onChange={(e) => setNewUnit((u) => ({ ...u, symbol: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void addUnit();
                      }
                    }}
                  />
                  <Button type="button" variant="outline" onClick={() => void addUnit()}>
                    Tambah
                  </Button>
                </div>
              )}
            </div>
          </FormSection>

          <FormSection title="Stok">
            <CheckRow
              label="Lacak stok"
              hint="Stok berkurang tiap terjual dan muncul di menu Stok."
              checked={form.track_stock}
              onChange={(track_stock) => set({ track_stock })}
            />
            {form.item_type !== "bundle" && (
              <CheckRow
                label="Pakai resep"
                hint="Yang berkurang saat dijual adalah stok bahan bakunya."
                checked={form.use_recipe}
                onChange={(use_recipe) => set({ use_recipe })}
              />
            )}
            {!form.id && form.track_stock && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="initial_stock">Stok awal{outlet ? ` · ${outlet.name}` : ""}</Label>
                <Input
                  id="initial_stock"
                  type="number"
                  min={0}
                  step="any"
                  value={form.initial_stock}
                  onChange={(e) => set({ initial_stock: e.target.value })}
                />
              </div>
            )}
          </FormSection>

          {commissionEnabled && (
            <FormSection title="Komisi karyawan">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="commission_type">Jenis komisi</Label>
                <Select
                  id="commission_type"
                  value={form.commission_type}
                  onChange={(e) => set({ commission_type: e.target.value as FormState["commission_type"] })}
                >
                  <option value="">Tanpa komisi</option>
                  <option value="percentage">Persen dari penjualan</option>
                  <option value="fixed">Rupiah per unit</option>
                </Select>
              </div>
              {form.commission_type && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="commission_value">
                    {form.commission_type === "percentage" ? "Persen komisi" : "Komisi per unit (Rp)"}
                  </Label>
                  <Input
                    id="commission_value"
                    type="number"
                    min={0}
                    max={form.commission_type === "percentage" ? 100 : undefined}
                    step="any"
                    placeholder="0"
                    value={form.commission_value}
                    onChange={(e) => set({ commission_value: e.target.value })}
                  />
                </div>
              )}
            </FormSection>
          )}
        </form>

        {form.id && (
          <div className="mt-6 flex flex-col gap-4">
            <VariantsSection itemId={form.id} basePrice={form.base_price} trackStock={form.track_stock} />
            {!openPrice && <PriceTiersSection itemId={form.id} />}
            <ItemModifiersSection itemId={form.id} />
            {(form.item_type === "bundle" || form.use_recipe) && (
              <RecipeCompositionSection itemId={form.id} itemType={form.item_type} />
            )}
          </div>
        )}
      </div>

      <footer className="flex shrink-0 flex-col gap-3 border-t border-border bg-muted/30 px-5 py-3">
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {form.id ? "Tutup" : "Batal"}
          </Button>
          <Button type="submit" form={FORM_ID} disabled={saving}>
            {saving ? "Menyimpan..." : "Simpan"}
          </Button>
        </div>
      </footer>
    </Modal>
  );
}

function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function CheckRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 transition-colors has-[:checked]:border-primary/50 has-[:checked]:bg-primary/5">
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}
