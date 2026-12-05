"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { Select } from "@/components/ui/select";
import { FormDisclosure } from "@/components/catalog/form-disclosure";
import { ItemPhotoField } from "@/components/catalog/item-photo-field";
import { ItemPreview, type ChecklistEntry } from "@/components/catalog/item-preview";
import { ITEM_TYPE_CHOICES, ItemTypePicker } from "@/components/catalog/item-type-picker";
import { VariantsSection } from "@/components/catalog/variants-section";
import { PriceTiersSection } from "@/components/catalog/price-tiers-section";
import { ItemModifiersSection } from "@/components/catalog/item-modifiers-section";
import { RecipeCompositionSection } from "@/components/catalog/recipe-composition-section";
import { apiClient, ApiError, assetUrl } from "@/lib/api-client";
import { marginOf } from "@/lib/catalog";
import { formatCurrency, formatPercent } from "@/lib/format";
import { parseQuantity } from "@/lib/stock";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import type { CatalogItem, Category, CommissionType, ItemDetail, ItemType, PricingType, Unit } from "@/lib/types";
import { cn } from "@/lib/utils";

const NEW_OPTION = "__new__";
const FORM_ID = "item-form";
const TEXTAREA_CLASS =
  "min-h-[4.5rem] w-full rounded-md border border-input bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Cara stok berkurang saat produk terjual — satu pilihan, bukan dua checkbox. */
type StockMode = "own" | "recipe" | "none";
type SectionKey = "variants" | "modifiers" | "tiers" | "recipe" | "details" | "commission";
type FieldKey = "name" | "base_price" | "initial_stock" | "commission_value";

export type EditableItem = ItemDetail & Partial<Pick<CatalogItem, "variant_count" | "modifier_group_count">>;

interface FormState {
  id: string | null;
  name: string;
  description: string;
  category_id: string;
  unit_id: string;
  sku: string;
  barcode: string;
  base_price: number;
  cost_price: number;
  item_type: ItemType;
  /** Harga diisi kasir (pricing_type "open"). */
  open_price: boolean;
  stock_mode: StockMode;
  commission_type: "" | CommissionType;
  commission_value: string;
  initial_stock: string;
  /** Lama pengerjaan jasa dalam menit; "" = tidak diisi. */
  duration_minutes: string;
}

interface PhotoState {
  /** URL tampilan: foto tersimpan, pratinjau blob:, atau null. */
  src: string | null;
  /** Foto baru yang belum diunggah. */
  blob: Blob | null;
  /** true = foto berubah (diganti/dihapus) dan belum disimpan. */
  dirty: boolean;
}

const STOCK_MODES: Record<StockMode, { label: string; hint: string }> = {
  own: { label: "Stok produk ini", hint: "Stok berkurang 1 setiap terjual dan tampil di menu Stok." },
  recipe: { label: "Dari bahan baku", hint: "Yang berkurang adalah stok bahan di resepnya." },
  none: { label: "Tidak pakai stok", hint: "Selalu bisa dijual, tanpa hitungan stok." },
};

/** Pilihan stok yang masuk akal per jenis; paket selalu mengikuti isinya. */
const STOCK_MODES_BY_TYPE: Record<ItemType, StockMode[]> = {
  product: ["own", "recipe", "none"],
  service: ["none", "recipe"],
  ingredient: ["own", "none"],
  bundle: [],
};

function stockModeOf(item: ItemDetail): StockMode {
  if (item.use_recipe) return "recipe";
  return item.track_stock ? "own" : "none";
}

function defaultStockMode(type: ItemType): StockMode {
  return STOCK_MODES_BY_TYPE[type][0] ?? "none";
}

function initialForm(item: ItemDetail | null, type: ItemType): FormState {
  return {
    id: item?.id ?? null,
    name: item?.name ?? "",
    description: item?.description ?? "",
    category_id: item?.category_id ?? "",
    unit_id: item?.unit_id ?? "",
    sku: item?.sku ?? "",
    barcode: item?.barcode ?? "",
    base_price: Number(item?.base_price ?? 0),
    cost_price: Number(item?.cost_price ?? 0),
    item_type: item?.item_type ?? type,
    open_price: item?.pricing_type === "open",
    stock_mode: item ? stockModeOf(item) : defaultStockMode(type),
    commission_type: item?.commission_type ?? "",
    commission_value: Number(item?.commission_value ?? 0) > 0 ? String(Number(item?.commission_value)) : "",
    initial_stock: "",
    duration_minutes: item?.duration_minutes ? String(item.duration_minutes) : "",
  };
}

const realId = (value: string) => (value && value !== NEW_OPTION ? value : "");

export function ItemFormModal({
  item,
  defaultType = "product",
  categories,
  units,
  onCategoryAdded,
  onUnitAdded,
  onSaved,
  onClose,
}: {
  /** null = produk baru. */
  item: EditableItem | null;
  /** Jenis yang disorot di langkah pertama (jenis terbanyak di katalog). */
  defaultType?: ItemType;
  categories: Category[];
  units: Unit[];
  onCategoryAdded: (category: Category) => void;
  onUnitAdded: (unit: Unit) => void;
  onSaved: () => void;
  onClose: () => void;
}) {
  // Stok awal produk baru dicatat di outlet yang dipilih di topbar.
  const outlet = useActiveOutlet();
  const settings = useBusinessSettings();
  const commissionEnabled = !!settings?.enable_commission;
  const bookingsEnabled = !!settings?.enable_bookings;

  const [step, setStep] = useState<"type" | "form">(item ? "form" : "type");
  const [form, setForm] = useState<FormState>(() => initialForm(item, defaultType));
  const [saved, setSaved] = useState<FormState>(() => initialForm(item, defaultType));
  /** pricing_type lama selain fixed/open (per_unit, tiered, …) dipertahankan apa adanya. */
  const legacyPricing = useRef<PricingType | null>(
    item && item.pricing_type !== "open" && item.pricing_type !== "fixed" ? item.pricing_type : null,
  );
  const [photo, setPhoto] = useState<PhotoState>({ src: assetUrl(item?.image_url), blob: null, dirty: false });
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [preparing, setPreparing] = useState<SectionKey | null>(null);
  const [openSections, setOpenSections] = useState<Set<SectionKey>>(
    () => new Set<SectionKey>(item?.item_type === "bundle" ? ["recipe"] : []),
  );
  const [counts, setCounts] = useState<Partial<Record<SectionKey, number>>>({
    variants: item?.variant_count,
    modifiers: item?.modifier_group_count,
  });
  const [recipeDirty, setRecipeDirty] = useState(false);
  const [changingType, setChangingType] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [newUnit, setNewUnit] = useState({ name: "", symbol: "" });
  const [inlineError, setInlineError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));
  const type = form.item_type;
  const isIngredient = type === "ingredient";
  const isBundle = type === "bundle";
  const typeChoice = ITEM_TYPE_CHOICES.find((c) => c.value === type)!;
  // Produk lama bisa punya kombinasi di luar daftar (mis. jasa yang melacak stok) — tetap ditampilkan.
  const stockModes = STOCK_MODES_BY_TYPE[type].includes(form.stock_mode) || isBundle
    ? STOCK_MODES_BY_TYPE[type]
    : [...STOCK_MODES_BY_TYPE[type], form.stock_mode];
  const margin = form.open_price ? null : marginOf(form.base_price, form.cost_price);
  const unit = units.find((u) => u.id === form.unit_id);
  const categoryId = realId(form.category_id) || null;
  const dirty = photo.dirty || JSON.stringify(form) !== JSON.stringify(saved);
  /** Jenis / cara stok berubah tapi belum disimpan → resep & isi paket server belum cocok. */
  const structureChanged = !!form.id && (saved.item_type !== form.item_type || saved.stock_mode !== form.stock_mode);

  // Blob pratinjau foto dibebaskan saat diganti / modal ditutup.
  useEffect(() => {
    const src = photo.src;
    return () => {
      if (src?.startsWith("blob:")) URL.revokeObjectURL(src);
    };
  }, [photo.src]);

  // Mode ubah: jumlah harga grosir & resep/isi paket untuk ringkasan bagian lipat.
  useEffect(() => {
    if (!item) return;
    const id = item.id;
    let active = true;
    const countOf = (path: string, key: SectionKey) =>
      apiClient
        .get<unknown[]>(`/catalog/items/${id}/${path}`)
        .then((rows) => active && setCounts((c) => ({ ...c, [key]: rows.length })))
        .catch(() => undefined);
    if (item.pricing_type !== "open") void countOf("price-tiers", "tiers");
    if (item.item_type === "bundle") void countOf("bundle-components", "recipe");
    else if (item.use_recipe) void countOf("recipe", "recipe");
    return () => {
      active = false;
    };
  }, [item]);

  function chooseType(next: ItemType) {
    setForm((f) => ({
      ...f,
      item_type: next,
      stock_mode: STOCK_MODES_BY_TYPE[next].includes(f.stock_mode) ? f.stock_mode : defaultStockMode(next),
    }));
    if (next === "bundle") setOpenSections((s) => new Set(s).add("recipe"));
  }

  function validate(): boolean {
    const next: Partial<Record<FieldKey, string>> = {};
    if (!form.name.trim()) next.name = "Nama produk wajib diisi.";
    if (!form.open_price && !isIngredient && form.base_price <= 0) {
      next.base_price = "Isi harga jual, atau centang “Harga diisi kasir”.";
    }
    if (commissionEnabled && form.commission_type === "percentage" && Number(form.commission_value) > 100) {
      next.commission_value = "Komisi persen maksimal 100.";
    }
    const asksInitialStock = !form.id && !isBundle && form.stock_mode === "own" && !!outlet;
    if (asksInitialStock && form.initial_stock.trim() && Number.isNaN(parseQuantity(form.initial_stock))) {
      next.initial_stock = "Angka tidak terbaca. Contoh: 1.000 atau 2,5.";
    }
    setErrors(next);
    const first = (["name", "base_price", "initial_stock", "commission_value"] as FieldKey[]).find((k) => next[k]);
    if (first) {
      if (first === "commission_value") setOpenSections((s) => new Set(s).add("commission"));
      // Tunggu render (bagian lipat bisa baru terbuka) sebelum memindah fokus.
      requestAnimationFrame(() => document.getElementById(first)?.focus());
      return false;
    }
    return true;
  }

  function buildPayload() {
    const pricing_type: PricingType = form.open_price ? "open" : (legacyPricing.current ?? "fixed");
    return {
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      category_id: realId(form.category_id) || undefined,
      unit_id: realId(form.unit_id) || undefined,
      sku: form.sku.trim() || undefined,
      barcode: form.barcode.trim() || undefined,
      base_price: form.open_price ? 0 : form.base_price,
      cost_price: form.cost_price || 0,
      item_type: form.item_type,
      pricing_type,
      // Paket: stok diambil dari isinya, bukan dari paket itu sendiri.
      track_stock: !isBundle && form.stock_mode === "own",
      use_recipe: !isBundle && form.stock_mode === "recipe",
      // Dipakai form booking untuk memperkirakan jam selesai; null = dikosongkan.
      ...(bookingsEnabled && form.item_type === "service"
        ? { duration_minutes: Number(form.duration_minutes) || null }
        : {}),
      // Hanya dikirim saat fitur komisi aktif supaya aturan lama tidak terhapus diam-diam.
      ...(commissionEnabled
        ? {
            commission_type: form.commission_type || null,
            commission_value: form.commission_type ? Number(form.commission_value) || 0 : 0,
          }
        : {}),
    };
  }

  /**
   * Simpan semua isian (buat / ubah + foto + stok awal). null = produk tidak
   * tersimpan; ok=false = produk tersimpan tetapi foto / stok awal gagal.
   */
  async function persist(): Promise<{ id: string; ok: boolean } | null> {
    setServerError(null);
    if (!validate()) return null;
    setSaving(true);
    try {
      const payload = buildPayload();
      const result = form.id
        ? await apiClient.patch<ItemDetail>(`/catalog/items/${form.id}`, payload)
        : await apiClient.post<ItemDetail>("/catalog/items", payload);
      const id = result.id;
      const creating = !form.id;
      // ID dipasang sebelum foto & stok awal: bila langkah itu gagal, "Simpan"
      // berikutnya mengubah produk yang sama, bukan membuat produk kembar.
      const persisted: FormState = { ...form, id, initial_stock: "" };
      setForm(persisted);
      setSaved(persisted);
      const problems: string[] = [];

      if (photo.dirty) {
        try {
          if (photo.blob) {
            const body = new FormData();
            body.append("file", photo.blob, photo.blob.type === "image/webp" ? "foto.webp" : "foto.jpg");
            const withPhoto = await apiClient.upload<ItemDetail>(`/catalog/items/${id}/image`, body);
            setPhoto({ src: assetUrl(withPhoto.image_url), blob: null, dirty: false });
          } else {
            await apiClient.delete(`/catalog/items/${id}/image`);
            setPhoto({ src: null, blob: null, dirty: false });
          }
        } catch (err) {
          const reason = err instanceof ApiError ? (err.status === 413 ? "ukuran maksimal 2 MB" : err.message) : "kesalahan jaringan";
          problems.push(`foto gagal disimpan (${reason})`);
        }
      }

      const initialStock = parseQuantity(form.initial_stock);
      if (creating && payload.track_stock && outlet && initialStock > 0) {
        try {
          await apiClient.post("/inventory/adjust", {
            outlet_id: outlet.id,
            item_id: id,
            new_quantity: initialStock,
            reason: "Stok awal saat produk dibuat",
          });
        } catch (err) {
          problems.push(`stok awal gagal dicatat (${err instanceof ApiError ? err.message : "kesalahan jaringan"}) — isi lewat menu Stok`);
        }
      }

      onSaved();
      if (problems.length) setServerError(`Produk tersimpan, tetapi ${problems.join("; ")}.`);
      return { id, ok: problems.length === 0 };
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Gagal menyimpan produk.");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleSave(mode: "close" | "again") {
    if (recipeDirty) {
      setOpenSections((s) => new Set(s).add("recipe"));
      setServerError(`${isBundle ? "Isi paket" : "Resep"} belum disimpan — klik “${isBundle ? "Simpan isi paket" : "Simpan resep"}” dulu.`);
      return;
    }
    const result = await persist();
    if (!result?.ok) return;
    toast.success(`${form.name.trim()} disimpan.`);
    if (mode === "close") return onClose();

    // Simpan & tambah lagi: jenis & kategori dipertahankan, sisanya kosong.
    const fresh = { ...initialForm(null, form.item_type), category_id: realId(form.category_id), stock_mode: form.stock_mode };
    legacyPricing.current = null;
    setForm(fresh);
    setSaved(fresh);
    setPhoto({ src: null, blob: null, dirty: false });
    setCounts({});
    setOpenSections(new Set(form.item_type === "bundle" ? ["recipe"] : []));
    setRecipeDirty(false);
    setErrors({});
    requestAnimationFrame(() => nameRef.current?.focus());
  }

  /** Simpan otomatis sebelum mengisi bagian yang butuh produk tersimpan (varian, resep, …). */
  async function ensureSaved(key: SectionKey): Promise<boolean> {
    if (form.id && !structureChanged) return true;
    if (!validate()) {
      toast.info("Lengkapi isian bertanda merah dulu — produk perlu disimpan sebelum bagian ini diisi.");
      return false;
    }
    setPreparing(key);
    const result = await persist();
    setPreparing(null);
    if (!result) return false;
    toast.success(`${form.name.trim()} disimpan. Lanjutkan melengkapi.`);
    return true;
  }

  async function toggleSection(key: SectionKey, needsId: boolean) {
    if (openSections.has(key)) {
      setOpenSections((s) => {
        const next = new Set(s);
        next.delete(key);
        return next;
      });
      return;
    }
    if (needsId && !form.id && !(await ensureSaved(key))) return;
    setOpenSections((s) => new Set(s).add(key));
  }

  function requestClose() {
    if (dirty || recipeDirty) setConfirmClose(true);
    else onClose();
  }

  async function addCategory() {
    if (!newCategory.trim()) return;
    setInlineError(null);
    try {
      const category = await apiClient.post<Category>("/catalog/categories", { name: newCategory.trim() });
      onCategoryAdded(category);
      set({ category_id: category.id });
      setNewCategory("");
    } catch (err) {
      setInlineError(err instanceof ApiError ? err.message : "Gagal menambah kategori.");
    }
  }

  async function addUnit() {
    if (!newUnit.name.trim() || !newUnit.symbol.trim()) return setInlineError("Isi nama dan simbol satuan.");
    setInlineError(null);
    try {
      const created = await apiClient.post<Unit>("/catalog/units", { name: newUnit.name.trim(), symbol: newUnit.symbol.trim() });
      onUnitAdded(created);
      set({ unit_id: created.id });
      setNewUnit({ name: "", symbol: "" });
    } catch (err) {
      setInlineError(err instanceof ApiError ? err.message : "Gagal menambah satuan.");
    }
  }

  const sectionCount = (key: SectionKey) => counts[key] ?? 0;

  // ── Pratinjau kartu kasir & kelengkapan ──────────────────────────────────
  const previewItem: CatalogItem = useMemo(
    () => ({
      id: form.id ?? "preview",
      name: form.name.trim() || "Nama produk",
      sku: null,
      barcode: null,
      category_id: categoryId,
      base_price: String(form.open_price ? 0 : form.base_price),
      image_url: photo.src,
      pricing_type: form.open_price ? "open" : "fixed",
      item_type: type,
      track_stock: form.stock_mode === "own",
      use_recipe: form.stock_mode === "recipe",
      variant_count: counts.variants ?? 0,
      modifier_group_count: counts.modifiers ?? 0,
      commission_type: null,
      commission_value: "0",
      duration_minutes: null,
      variant_barcodes: [],
      // Kartu pratinjau tidak menampilkan satuan.
      unit: null,
    }),
    [form, photo.src, categoryId, type, counts.variants, counts.modifiers],
  );
  const initialStockNumber = parseQuantity(form.initial_stock) || 0;
  const previewStock =
    !form.id && !isBundle && form.stock_mode === "own"
      ? { remaining: initialStockNumber, status: initialStockNumber > 0 ? ("ok" as const) : ("out" as const) }
      : null;

  const checklist: ChecklistEntry[] = [
    {
      label: form.open_price ? "Nama produk" : isIngredient ? "Nama bahan" : "Nama & harga jual",
      state: form.name.trim() && (form.open_price || isIngredient || form.base_price > 0) ? "done" : "todo",
      hint: "Wajib diisi.",
    },
    { label: "Kategori", state: categoryId ? "done" : "todo", hint: "Memudahkan kasir mencari produk." },
    { label: "Foto", state: photo.src ? "done" : "todo", hint: "Opsional." },
  ];
  if (form.stock_mode === "recipe" && !isBundle) {
    checklist.push({
      label: "Resep bahan baku",
      state: sectionCount("recipe") > 0 ? "done" : "warn",
      hint: "Tanpa resep, tidak ada stok yang berkurang.",
    });
  } else if (!form.open_price) {
    checklist.push(
      margin && margin.profit < 0
        ? { label: "Harga modal (HPP)", state: "warn", hint: "Harga jual lebih rendah dari modal." }
        : { label: "Harga modal (HPP)", state: form.cost_price > 0 ? "done" : "todo", hint: "Supaya laba di Laporan akurat." },
    );
  }
  if (isBundle) {
    checklist.push({
      label: "Isi paket",
      state: sectionCount("recipe") > 0 ? "done" : "warn",
      hint: "Paket tanpa isi tidak mengurangi stok apa pun.",
    });
  }
  if (previewStock && previewStock.status === "out") {
    checklist.push({ label: "Stok awal", state: "warn", hint: "Stok 0 → tampil “Habis” di kasir sampai stok diisi." });
  }

  // ── Render ───────────────────────────────────────────────────────────────
  const unitField = (
    <div className="flex flex-col gap-1.5">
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
      {form.unit_id === NEW_OPTION ? (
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
            className="w-20"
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
      ) : (
        <p className="text-xs text-muted-foreground">
          {unit?.allow_decimal ? `Kasir bisa input desimal, mis. 1,5 ${unit.symbol}.` : "Mis. pcs, porsi, kg, liter."}
        </p>
      )}
    </div>
  );

  const typeStep = (
    <div className="flex flex-col gap-4 p-5">
      <div>
        <p className="text-base font-semibold">Apa yang mau dijual?</p>
        <p className="text-sm text-muted-foreground">Pilihan ini menentukan isian yang muncul. Bisa diganti nanti.</p>
      </div>
      <ItemTypePicker value={type} onChange={chooseType} onConfirm={() => setStep("form")} />
    </div>
  );

  const formStep = (
    <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-8">
      <form
        id={FORM_ID}
        noValidate
        className="flex min-w-0 flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSave("close");
        }}
      >
        {/* Jenis produk */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/60 px-3 py-2">
            <span className="flex min-w-0 items-center gap-2 text-sm">
              <typeChoice.icon aria-hidden className="h-4 w-4 shrink-0 text-primary" />
              <span className="font-semibold">{typeChoice.label}</span>
              <span className="truncate text-muted-foreground">· {typeChoice.description}</span>
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 shrink-0 text-primary"
              onClick={() => (form.id ? setChangingType((v) => !v) : setStep("type"))}
            >
              {changingType ? "Selesai" : "Ganti jenis"}
            </Button>
          </div>
          {changingType && <ItemTypePicker compact value={type} onChange={chooseType} />}
        </div>

        <FormSection title="Informasi dasar">
          <ItemPhotoField
            src={photo.src}
            name={form.name}
            categoryId={categoryId}
            onPick={(blob) => setPhoto({ src: URL.createObjectURL(blob), blob, dirty: true })}
            onRemove={() => setPhoto({ src: null, blob: null, dirty: !!item?.image_url || !!form.id })}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="name" label={isIngredient ? "Nama bahan" : "Nama produk"} required error={errors.name} className="sm:col-span-2">
              <Input
                id="name"
                ref={nameRef}
                autoFocus={!item}
                maxLength={150}
                placeholder={isIngredient ? "mis. Gula Pasir" : type === "service" ? "mis. Cuci Setrika" : "mis. Es Teh Manis"}
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? "name-error" : undefined}
                className={cn(errors.name && "border-destructive")}
                value={form.name}
                onChange={(e) => {
                  set({ name: e.target.value });
                  if (errors.name) setErrors((x) => ({ ...x, name: undefined }));
                }}
              />
            </Field>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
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
                    placeholder="mis. Minuman"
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
          </div>
        </FormSection>

        <FormSection title="Harga">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              id="base_price"
              label={isIngredient ? "Harga jual (opsional)" : "Harga jual"}
              required={!isIngredient && !form.open_price}
              error={errors.base_price}
              hint={isIngredient && !errors.base_price ? "Kosongkan bila bahan ini tidak dijual eceran." : undefined}
            >
              <MoneyInput
                id="base_price"
                value={form.open_price ? 0 : form.base_price}
                onValueChange={(base_price) => {
                  set({ base_price });
                  if (errors.base_price) setErrors((x) => ({ ...x, base_price: undefined }));
                }}
                disabled={form.open_price}
                aria-invalid={!!errors.base_price}
                aria-describedby={errors.base_price ? "base_price-error" : undefined}
                className={cn(errors.base_price && "border-destructive")}
                placeholder={form.open_price ? "Diisi kasir saat jual" : "Rp 0"}
              />
            </Field>
            <Field
              id="cost_price"
              label="Harga modal / HPP"
              hint={form.stock_mode === "recipe" && !isBundle ? "Laporan memakai harga bahan di resep." : "Opsional — untuk hitung laba."}
            >
              <MoneyInput id="cost_price" placeholder="Rp 0" value={form.cost_price} onValueChange={(cost_price) => set({ cost_price })} />
            </Field>
          </div>
          {margin && (
            <p className="text-sm">
              Untung per {unit?.symbol ?? "item"}{" "}
              <span className={cn("font-semibold", margin.profit < 0 ? "text-destructive" : "text-success")}>{formatCurrency(margin.profit)}</span>
              <span className="text-muted-foreground"> · margin {formatPercent(margin.percent)}</span>
            </p>
          )}
          <CheckRow
            label="Harga diisi kasir saat menjual"
            hint="Untuk harga yang berubah-ubah, mis. sayur timbang, jasa custom, atau donasi."
            checked={form.open_price}
            onChange={(open_price) => {
              set({ open_price });
              if (open_price) setErrors((x) => ({ ...x, base_price: undefined }));
            }}
          />
          {bookingsEnabled && type === "service" && (
            <Field id="duration_minutes" label="Lama pengerjaan (menit)" hint="Opsional — mengisi perkiraan jam selesai di Booking." className="sm:max-w-xs">
              <Input
                id="duration_minutes"
                inputMode="numeric"
                placeholder="mis. 45"
                maxLength={6}
                value={form.duration_minutes}
                onChange={(e) => set({ duration_minutes: e.target.value.replace(/\D/g, "") })}
              />
            </Field>
          )}
        </FormSection>

        <FormSection title={isBundle ? "Stok" : "Stok & satuan"}>
          {isBundle ? (
            <p className="rounded-xl bg-muted/60 px-3 py-2.5 text-sm text-muted-foreground">
              Stok paket mengikuti isinya — saat paket terjual, stok tiap produk di <span className="font-medium text-foreground">Isi paket</span> ikut berkurang.
            </p>
          ) : (
            <>
              <div role="radiogroup" aria-label="Cara stok dihitung" className={cn("grid gap-2", stockModes.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
                {stockModes.map((mode) => (
                  <label
                    key={mode}
                    className={cn(
                      "flex cursor-pointer flex-col gap-0.5 rounded-xl border p-3 transition-colors",
                      "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                      form.stock_mode === mode ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:border-primary/50",
                    )}
                  >
                    <input
                      type="radio"
                      name="stock_mode"
                      className="sr-only"
                      checked={form.stock_mode === mode}
                      onChange={() => set({ stock_mode: mode })}
                    />
                    <span className="text-sm font-medium">{STOCK_MODES[mode].label}</span>
                    <span className="text-xs text-muted-foreground">{STOCK_MODES[mode].hint}</span>
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {!form.id && form.stock_mode === "own" && (
                  <Field id="initial_stock" label="Stok awal" error={errors.initial_stock} hint={outlet ? `Dicatat di outlet ${outlet.name}.` : "Pilih outlet di atas untuk mencatat stok."}>
                    <div className="relative">
                      <Input
                        id="initial_stock"
                        inputMode="decimal"
                        placeholder="0"
                        disabled={!outlet}
                        value={form.initial_stock}
                        onChange={(e) => {
                          set({ initial_stock: e.target.value.replace(/[^\d.,]/g, "") });
                          if (errors.initial_stock) setErrors((x) => ({ ...x, initial_stock: undefined }));
                        }}
                        aria-invalid={!!errors.initial_stock}
                        aria-describedby={errors.initial_stock ? "initial_stock-error" : undefined}
                        className={cn("pr-14", errors.initial_stock && "border-destructive")}
                      />
                      {unit && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">{unit.symbol}</span>}
                    </div>
                  </Field>
                )}
                {unitField}
              </div>
            </>
          )}
        </FormSection>

        {/* Bagian lanjutan — semuanya opsional kecuali isi paket. */}
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">
            {isBundle ? "Isi paket & pengaturan lanjutan" : "Pengaturan lanjutan"}
            {!isBundle && <span className="font-normal text-muted-foreground"> (opsional)</span>}
          </h3>

          {(isBundle || form.stock_mode === "recipe") && (
            <FormDisclosure
              title={isBundle ? "Isi paket" : "Resep bahan baku"}
              hint={isBundle ? "Produk apa saja yang ada di dalam paket ini?" : "Bahan apa saja yang terpakai untuk 1 produk ini?"}
              summary={sectionCount("recipe") ? `${sectionCount("recipe")} ${isBundle ? "produk" : "bahan"}` : null}
              open={openSections.has("recipe")}
              busy={preparing === "recipe"}
              onToggle={() => void toggleSection("recipe", true)}
            >
              {form.id && !structureChanged ? (
                <RecipeCompositionSection
                  key={`${form.id}-${type}`}
                  itemId={form.id}
                  itemType={type}
                  onCountChange={(n) => setCounts((c) => ({ ...c, recipe: n }))}
                  onDirtyChange={setRecipeDirty}
                />
              ) : (
                <NeedsSave
                  busy={preparing === "recipe"}
                  message={
                    structureChanged
                      ? "Jenis / cara stok baru berubah. Simpan dulu supaya bagian ini memakai pengaturan baru."
                      : "Produk perlu disimpan dulu sebelum bagian ini diisi."
                  }
                  onSave={() => void ensureSaved("recipe")}
                />
              )}
            </FormDisclosure>
          )}

          {!isIngredient && (
            <FormDisclosure
              title="Punya ukuran, rasa, atau warna?"
              hint="Tambah varian dengan harga sendiri — mis. Kecil / Besar, Pedas / Original."
              summary={sectionCount("variants") ? `${sectionCount("variants")} varian` : null}
              open={openSections.has("variants")}
              busy={preparing === "variants"}
              onToggle={() => void toggleSection("variants", true)}
            >
              {form.id && (
                <VariantsSection
                  itemId={form.id}
                  basePrice={form.base_price}
                  trackStock={form.stock_mode === "own"}
                  onCountChange={(n) => setCounts((c) => ({ ...c, variants: n }))}
                />
              )}
            </FormDisclosure>
          )}

          {!isIngredient && (
            <FormDisclosure
              title="Ada pilihan tambahan?"
              hint="Topping, level gula, ekstra keju — ditanyakan kasir saat menjual."
              summary={sectionCount("modifiers") ? `${sectionCount("modifiers")} grup` : null}
              open={openSections.has("modifiers")}
              busy={preparing === "modifiers"}
              onToggle={() => void toggleSection("modifiers", true)}
            >
              {form.id && <ItemModifiersSection itemId={form.id} onCountChange={(n) => setCounts((c) => ({ ...c, modifiers: n }))} />}
            </FormDisclosure>
          )}

          {!isIngredient && !form.open_price && (
            <FormDisclosure
              title="Beli banyak lebih murah?"
              hint="Harga grosir — harga satuan turun mulai jumlah tertentu."
              summary={sectionCount("tiers") ? `${sectionCount("tiers")} harga` : null}
              open={openSections.has("tiers")}
              busy={preparing === "tiers"}
              onToggle={() => void toggleSection("tiers", true)}
            >
              {form.id && <PriceTiersSection itemId={form.id} onCountChange={(n) => setCounts((c) => ({ ...c, tiers: n }))} />}
            </FormDisclosure>
          )}

          <FormDisclosure
            title="Barcode, SKU & deskripsi"
            hint={isBundle ? "Kode untuk scanner, satuan, dan keterangan produk." : "Kode untuk scanner dan keterangan produk."}
            summary={[form.barcode && "Barcode", form.sku && "SKU"].filter(Boolean).join(" · ") || null}
            open={openSections.has("details")}
            onToggle={() => void toggleSection("details", false)}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field id="barcode" label="Barcode" hint="Arahkan scanner ke kolom ini.">
                <Input
                  id="barcode"
                  maxLength={60}
                  placeholder="Scan atau ketik"
                  value={form.barcode}
                  onChange={(e) => set({ barcode: e.target.value })}
                  // Scanner menutup kode dengan Enter — jangan langsung menyimpan form.
                  onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                />
              </Field>
              <Field id="sku" label="SKU / kode produk" hint="Kode internal, mis. MNM-001.">
                <Input id="sku" maxLength={60} value={form.sku} onChange={(e) => set({ sku: e.target.value })} />
              </Field>
              {isBundle && unitField}
              <Field id="description" label="Deskripsi" hint="Tampil di layar pilihan kasir." className="sm:col-span-2">
                <textarea
                  id="description"
                  rows={2}
                  maxLength={500}
                  className={TEXTAREA_CLASS}
                  placeholder="mis. Teh melati dengan gula aren"
                  value={form.description}
                  onChange={(e) => set({ description: e.target.value })}
                />
              </Field>
            </div>
          </FormDisclosure>

          {commissionEnabled && (
            <FormDisclosure
              title="Komisi karyawan"
              hint="Bonus untuk karyawan yang melayani produk ini."
              summary={
                form.commission_type === "percentage"
                  ? `${form.commission_value || 0}%`
                  : form.commission_type === "fixed"
                    ? formatCurrency(Number(form.commission_value) || 0)
                    : null
              }
              open={openSections.has("commission")}
              onToggle={() => void toggleSection("commission", false)}
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="commission_type">Jenis komisi</Label>
                  <Select
                    id="commission_type"
                    value={form.commission_type}
                    onChange={(e) => set({ commission_type: e.target.value as FormState["commission_type"] })}
                  >
                    <option value="">Tanpa komisi</option>
                    <option value="percentage">Persen dari penjualan</option>
                    <option value="fixed">Rupiah per item</option>
                  </Select>
                </div>
                {form.commission_type && (
                  <Field
                    id="commission_value"
                    label={form.commission_type === "percentage" ? "Persen komisi" : "Komisi per item (Rp)"}
                    error={errors.commission_value}
                  >
                    <Input
                      id="commission_value"
                      type="number"
                      min={0}
                      max={form.commission_type === "percentage" ? 100 : undefined}
                      step="any"
                      placeholder="0"
                      aria-invalid={!!errors.commission_value}
                      value={form.commission_value}
                      onChange={(e) => set({ commission_value: e.target.value })}
                    />
                  </Field>
                )}
              </div>
            </FormDisclosure>
          )}
        </div>
        {inlineError && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {inlineError}
          </p>
        )}
      </form>

      <aside className="lg:sticky lg:top-0 lg:self-start">
        <div className="rounded-2xl border border-border bg-muted/30 p-4">
          <ItemPreview
            item={previewItem}
            stock={previewStock}
            categoryName={categories.find((c) => c.id === categoryId)?.name}
            checklist={checklist}
          />
        </div>
      </aside>
    </div>
  );

  return (
    <>
      <Modal
        open
        onClose={requestClose}
        title={form.id ? "Ubah Produk" : "Produk Baru"}
        description={
          step === "type"
            ? "Langkah 1 dari 2 · Pilih jenis"
            : form.id
              ? saved.name || form.name
              : "Langkah 2 dari 2 · Isi nama dan harga — sisanya opsional"
        }
        className={step === "type" ? "sm:max-w-2xl" : "sm:max-w-5xl"}
        bodyClassName="flex flex-col overflow-hidden p-0"
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{step === "type" ? typeStep : formStep}</div>

        <footer className="flex shrink-0 flex-col gap-3 border-t border-border bg-muted/30 px-5 py-3">
          {serverError && step === "form" && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {serverError}
            </p>
          )}
          {step === "type" ? (
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Batal
              </Button>
              <Button type="button" onClick={() => setStep("form")}>
                Lanjut
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!item && !form.id && (
                <Button type="button" variant="ghost" className="mr-auto" onClick={() => setStep("type")}>
                  <ArrowLeft className="h-4 w-4" /> Jenis
                </Button>
              )}
              <Button type="button" variant="outline" onClick={requestClose}>
                {form.id && !dirty ? "Tutup" : "Batal"}
              </Button>
              {!item && (
                <Button type="button" variant="outline" disabled={saving} onClick={() => void handleSave("again")}>
                  Simpan & tambah lagi
                </Button>
              )}
              <Button type="submit" form={FORM_ID} disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan"}
              </Button>
            </div>
          )}
        </footer>
      </Modal>

      <ConfirmDialog
        open={confirmClose}
        title="Buang perubahan?"
        description="Perubahan yang belum disimpan akan hilang."
        confirmLabel="Buang"
        destructive
        onConfirm={() => {
          setConfirmClose(false);
          onClose();
        }}
        onClose={() => setConfirmClose(false)}
      />
    </>
  );
}

function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Field({
  id,
  label,
  required = false,
  hint,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {required && (
          <span aria-hidden className="text-destructive">
            {" "}
            *
          </span>
        )}
      </Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

function NeedsSave({ message, busy, onSave }: { message: string; busy: boolean; onSave: () => void }) {
  return (
    <div className="flex flex-col gap-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <span>{message}</span>
      <Button type="button" size="sm" variant="outline" className="shrink-0" disabled={busy} onClick={onSave}>
        {busy ? "Menyimpan..." : "Simpan & lanjut"}
      </Button>
    </div>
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
