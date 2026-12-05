"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, Search, Trash2 } from "lucide-react";
import { OptionRow, SectionHeader } from "@/components/pos/item-options-modal";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { adjustmentText, GROUP_TEMPLATES, minRequired, ruleText, type GroupTemplate } from "@/lib/modifiers";
import { toast } from "@/lib/stores/toast-store";
import type { ModifierGroupDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface EditorProduct {
  id: string;
  name: string;
  category: string | null;
}

export interface EditorIngredient {
  id: string;
  name: string;
}

interface OptionRowState {
  /** id server; null = pilihan baru. */
  id: string | null;
  key: string;
  name: string;
  /** Rupiah (selalu positif); arah ditentukan `negative`. */
  price: number;
  /** true = potongan harga (mis. tanpa nasi). */
  negative: boolean;
  ingredient_id: string;
  ingredient_qty: string;
  is_active: boolean;
  /** Bagian "potong stok bahan" dibuka. */
  showStock: boolean;
}

let rowSeq = 0;
const newKey = () => `row-${++rowSeq}`;

function emptyRow(): OptionRowState {
  return { id: null, key: newKey(), name: "", price: 0, negative: false, ingredient_id: "", ingredient_qty: "", is_active: true, showStock: false };
}

function rowsOf(group: ModifierGroupDetail | null): OptionRowState[] {
  if (!group || group.modifiers.length === 0) return [emptyRow(), emptyRow()];
  return group.modifiers.map((m) => ({
    id: m.id,
    key: m.id,
    name: m.name,
    price: Math.abs(Number(m.price_adjustment)),
    negative: Number(m.price_adjustment) < 0,
    ingredient_id: m.ingredient_item_id ?? "",
    ingredient_qty: m.ingredient_qty ? String(Number(m.ingredient_qty)) : "",
    is_active: m.is_active,
    showStock: !!m.ingredient_item_id,
  }));
}

const QTY = /^\d+(\.\d{1,4})?$/;
const digits = (text: string) => Math.min(99, Number(text.replace(/\D/g, "").slice(0, 2)) || 0);

/**
 * Satu jendela untuk seluruh grup: nama, aturan memilih (kartu, bukan angka
 * min/maks mentah), daftar pilihan + harga, dan produk pemakainya — dengan
 * pratinjau persis seperti yang dilihat kasir.
 */
export function ModifierGroupEditor({
  group,
  products,
  ingredients,
  focusProducts = false,
  onSaved,
  onClose,
}: {
  /** null = grup baru. */
  group: ModifierGroupDetail | null;
  products: EditorProduct[];
  ingredients: EditorIngredient[];
  /** Buka langsung di bagian "Dipakai di produk". */
  focusProducts?: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [groupId, setGroupId] = useState<string | null>(group?.id ?? null);
  const [name, setName] = useState(group?.name ?? "");
  const [required, setRequired] = useState(group?.is_required ?? false);
  const [multiple, setMultiple] = useState(group ? group.selection_type === "multiple" && group.max_select > 1 : false);
  const [max, setMax] = useState(group && group.max_select > 1 ? group.max_select : 3);
  const [min, setMin] = useState(group && group.min_select > 0 ? group.min_select : 1);
  const [rows, setRows] = useState<OptionRowState[]>(() => rowsOf(group));
  const initialItems = useMemo(() => new Set(group?.item_modifier_groups.map((l) => l.item_id) ?? []), [group]);
  const [itemIds, setItemIds] = useState<Set<string>>(() => new Set(initialItems));
  const [productQuery, setProductQuery] = useState("");
  const [preview, setPreview] = useState<string[]>([]);
  const [errors, setErrors] = useState<{ name?: string; options?: string; rows?: Record<string, string> }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const productsRef = useRef<HTMLDivElement>(null);
  const snapshot = useRef(JSON.stringify({ name, required, multiple, max, min, rows, items: [...itemIds].sort() }));

  useEffect(() => {
    if (focusProducts) requestAnimationFrame(() => productsRef.current?.scrollIntoView({ block: "start" }));
  }, [focusProducts]);

  const rules = {
    selection_type: multiple ? ("multiple" as const) : ("single" as const),
    is_required: required,
    min_select: required ? (multiple ? Math.min(min, max) : 1) : 0,
    max_select: multiple ? max : 1,
  };
  const activeRows = rows.filter((r) => r.is_active && r.name.trim());
  const needed = minRequired(rules);
  const dirty =
    JSON.stringify({ name, required, multiple, max, min, rows, items: [...itemIds].sort() }) !== snapshot.current;

  const setRow = (key: string, patch: Partial<OptionRowState>) =>
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  function addRow(focus = true) {
    const row = emptyRow();
    setRows((list) => [...list, row]);
    if (focus) requestAnimationFrame(() => document.getElementById(`opt-name-${row.key}`)?.focus());
  }

  function applyTemplate(t: GroupTemplate) {
    setName(t.name);
    setRequired(t.required);
    setMultiple(t.multiple);
    setMax(t.multiple ? t.max : 3);
    setMin(1);
    setRows(t.options.map((o) => ({ ...emptyRow(), name: o.name, price: o.price })));
    setErrors({});
  }

  function validate(): boolean {
    const next: typeof errors = { rows: {} };
    if (!name.trim()) next.name = "Nama grup wajib diisi.";
    for (const r of rows) {
      if (!r.name.trim() && r.id) next.rows![r.key] = "Nama pilihan tidak boleh kosong.";
      if (r.name.trim() && r.ingredient_id) {
        const q = r.ingredient_qty.trim().replace(",", ".");
        if (!QTY.test(q) || Number(q) <= 0) next.rows![r.key] = "Isi jumlah bahan yang terpakai (maks. 4 desimal).";
      }
    }
    const names = activeRows.map((r) => r.name.trim().toLowerCase());
    const dup = names.find((n, i) => names.indexOf(n) !== i);
    if (activeRows.length === 0) next.options = "Tambahkan minimal satu pilihan.";
    else if (activeRows.length < needed) next.options = `Grup wajib ini butuh minimal ${needed} pilihan aktif.`;
    else if (dup) next.options = `Ada nama pilihan yang sama: “${dup}”.`;
    else if (multiple && max > activeRows.length) next.options = `Maksimal ${max} pilihan, tetapi hanya ada ${activeRows.length} pilihan aktif.`;
    setErrors(next);
    const firstRow = rows.find((r) => next.rows![r.key]);
    const target = next.name ? "group-name" : firstRow ? `opt-name-${firstRow.key}` : next.options ? "options-heading" : null;
    if (target) requestAnimationFrame(() => document.getElementById(target)?.focus());
    return !target;
  }

  async function handleSave() {
    setServerError(null);
    if (!validate()) return;
    setSaving(true);
    try {
      // 1. Grup
      const body = { name: name.trim(), ...rules };
      let id = groupId;
      if (id) await apiClient.patch(`/catalog/modifier-groups/${id}`, body);
      else {
        const created = await apiClient.post<{ id: string }>("/catalog/modifier-groups", body);
        id = created.id;
        // Dipasang sebelum pilihan: bila langkah berikut gagal, Simpan ulang tidak membuat grup kembar.
        setGroupId(id);
      }

      // 2. Pilihan — baru dibuat, lama diubah bila berbeda.
      const original = new Map(group?.modifiers.map((m) => [m.id, m]) ?? []);
      for (const r of rows) {
        if (!r.name.trim() && !r.id) continue;
        const payload = {
          name: r.name.trim(),
          price_adjustment: r.negative ? -r.price : r.price,
          ingredient_item_id: r.ingredient_id || null,
          ingredient_qty: r.ingredient_id ? Number(r.ingredient_qty.replace(",", ".")) : null,
        };
        const base = `/catalog/modifier-groups/${id}/modifiers`;
        if (!r.id) {
          const created = await apiClient.post<{ id: string }>(
            base,
            r.ingredient_id ? payload : { name: payload.name, price_adjustment: payload.price_adjustment },
          );
          const row = { ...r, id: created.id };
          setRows((list) => list.map((x) => (x.key === r.key ? row : x)));
          if (!r.is_active) await apiClient.patch(`${base}/${created.id}`, { is_active: false });
          continue;
        }
        const before = original.get(r.id);
        const changed =
          !before ||
          before.name !== payload.name ||
          Number(before.price_adjustment) !== payload.price_adjustment ||
          (before.ingredient_item_id ?? null) !== payload.ingredient_item_id ||
          Number(before.ingredient_qty ?? 0) !== Number(payload.ingredient_qty ?? 0) ||
          before.is_active !== r.is_active;
        if (changed) await apiClient.patch(`${base}/${r.id}`, { ...payload, is_active: r.is_active });
      }

      // 3. Produk pemakai
      const items = [...itemIds];
      const itemsChanged = items.length !== initialItems.size || items.some((i) => !initialItems.has(i));
      if (itemsChanged || !group) await apiClient.put(`/catalog/modifier-groups/${id}/items`, { item_ids: items });

      toast.success(
        items.length
          ? `${body.name} disimpan · dipakai di ${items.length} produk.`
          : `${body.name} disimpan. Pasang ke produk supaya muncul di kasir.`,
      );
      onSaved();
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Gagal menyimpan grup.");
      setSaving(false);
    }
  }

  // ── Produk ───────────────────────────────────────────────────────────────
  const q = productQuery.trim().toLowerCase();
  const shownProducts = useMemo(() => {
    const list = products.filter((p) => !q || p.name.toLowerCase().includes(q) || p.category?.toLowerCase().includes(q));
    // Yang sudah dipilih di atas supaya terlihat tanpa menggulir.
    return [...list].sort((a, b) => Number(initialItems.has(b.id)) - Number(initialItems.has(a.id)));
  }, [products, q, initialItems]);
  const allShownSelected = shownProducts.length > 0 && shownProducts.every((p) => itemIds.has(p.id));

  function toggleProduct(id: string) {
    setItemIds((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllShown() {
    setItemIds((s) => {
      const next = new Set(s);
      for (const p of shownProducts) {
        if (allShownSelected) next.delete(p.id);
        else next.add(p.id);
      }
      return next;
    });
  }

  // ── Pratinjau kasir ──────────────────────────────────────────────────────
  const single = !multiple;
  const previewRows = activeRows.length ? activeRows : [];
  function togglePreview(key: string) {
    setPreview((p) => {
      if (single) return p.includes(key) && !required ? [] : [key];
      if (p.includes(key)) return p.filter((k) => k !== key);
      return p.length >= max ? p : [...p, key];
    });
  }
  const pickedCount = preview.filter((k) => previewRows.some((r) => r.key === k)).length;

  const form = (
    <form
      id="modifier-group-form"
      noValidate
      className="flex min-w-0 flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void handleSave();
      }}
    >
      {!group && !groupId && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Mulai dari contoh</p>
          <div className="flex flex-wrap gap-2">
            {GROUP_TEMPLATES.map((t) => (
              <button
                key={t.name}
                type="button"
                onClick={() => applyTemplate(t)}
                className={cn(
                  "flex flex-col rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  name === t.name ? "border-primary bg-primary/5" : "border-border hover:border-primary/50",
                )}
              >
                <span className="text-sm font-medium">{t.name}</span>
                <span className="text-xs text-muted-foreground">{t.hint}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Semua isian bisa diubah setelah memilih contoh.</p>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="group-name">
          Nama grup <span aria-hidden className="text-destructive">*</span>
        </Label>
        <Input
          id="group-name"
          autoFocus
          maxLength={100}
          placeholder="mis. Level Pedas, Topping, Ukuran Porsi"
          aria-invalid={!!errors.name}
          className={cn(errors.name && "border-destructive")}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (errors.name) setErrors((x) => ({ ...x, name: undefined }));
          }}
        />
        {errors.name ? (
          <p className="text-xs font-medium text-destructive">{errors.name}</p>
        ) : (
          <p className="text-xs text-muted-foreground">Judul yang dilihat kasir, mis. “Level Gula”.</p>
        )}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">Kasir wajib memilih?</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <ChoiceCard name="required" checked={required} onChange={() => setRequired(true)} title="Wajib" hint="Produk belum bisa masuk keranjang sebelum dipilih. Cocok untuk level pedas, suhu." />
          <ChoiceCard name="required" checked={!required} onChange={() => setRequired(false)} title="Boleh dilewati" hint="Kasir hanya memilih bila pembeli minta. Cocok untuk topping, ekstra." />
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">Berapa yang boleh dipilih?</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <ChoiceCard name="multiple" checked={!multiple} onChange={() => setMultiple(false)} title="Satu saja" hint="Mis. pilih salah satu: Dingin atau Panas." />
          <ChoiceCard name="multiple" checked={multiple} onChange={() => setMultiple(true)} title="Beberapa" hint="Mis. boleh ambil Keju dan Telur sekaligus." />
        </div>
        {multiple && (
          <div className="mt-1 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl bg-muted/60 px-3 py-2.5">
            {required && <Stepper label="Minimal" value={Math.min(min, max)} min={1} max={max} onChange={setMin} />}
            <Stepper label="Maksimal" value={max} min={Math.max(2, required ? min : 2)} max={99} onChange={setMax} />
            <span className="text-xs text-muted-foreground">Kasir melihat: “{ruleText(rules)}”</span>
          </div>
        )}
      </fieldset>

      <section className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h3 id="options-heading" tabIndex={-1} className="text-sm font-semibold outline-none">
              Daftar pilihan
            </h3>
            <p className="text-xs text-muted-foreground">Harga 0 = gratis. Pilih “−” untuk potongan, mis. tanpa nasi −Rp 3.000.</p>
          </div>
        </div>
        <ul className="flex flex-col gap-2">
          {rows.map((r, index) => {
            const rowError = errors.rows?.[r.key];
            return (
              <li key={r.key} className={cn("rounded-xl border bg-card p-2.5", rowError ? "border-destructive" : "border-border", !r.is_active && "bg-muted/40")}>
                <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <Input
                    id={`opt-name-${r.key}`}
                    aria-label={`Nama pilihan ${index + 1}`}
                    maxLength={100}
                    placeholder={index === 0 ? "mis. Keju" : "Nama pilihan"}
                    className={cn("min-w-0 flex-1 basis-full sm:basis-auto", !r.is_active && "text-muted-foreground line-through")}
                    value={r.name}
                    onChange={(e) => setRow(r.key, { name: e.target.value })}
                    onKeyDown={(e) => {
                      // Enter di baris terakhir = tambah baris baru (seperti daftar di kertas).
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (index === rows.length - 1 && r.name.trim()) addRow();
                        else document.getElementById(`opt-name-${rows[index + 1]?.key}`)?.focus();
                      }
                    }}
                  />
                  <div className="flex shrink-0 overflow-hidden rounded-md border border-input" role="group" aria-label="Arah harga">
                    {(["+", "−"] as const).map((sign) => {
                      const on = sign === "−" ? r.negative : !r.negative;
                      return (
                        <button
                          key={sign}
                          type="button"
                          aria-pressed={on}
                          aria-label={sign === "+" ? "Menambah harga" : "Mengurangi harga"}
                          onClick={() => setRow(r.key, { negative: sign === "−" })}
                          className={cn("flex h-10 w-9 items-center justify-center text-sm font-semibold transition-colors", on ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-muted")}
                        >
                          {sign === "+" ? <Plus className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
                        </button>
                      );
                    })}
                  </div>
                  <MoneyInput
                    aria-label={`Harga ${r.name || `pilihan ${index + 1}`}`}
                    placeholder="Gratis"
                    className="w-28 shrink-0"
                    value={r.price}
                    onValueChange={(v) => setRow(r.key, { price: v })}
                  />
                  {r.id ? (
                    <label className="flex h-10 shrink-0 cursor-pointer items-center gap-2 px-1 text-xs text-muted-foreground">
                      <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={r.is_active} onChange={(e) => setRow(r.key, { is_active: e.target.checked })} />
                      Aktif
                    </label>
                  ) : (
                    <Button type="button" size="icon" variant="ghost" className="shrink-0 text-muted-foreground" aria-label={`Hapus baris ${r.name || index + 1}`} onClick={() => setRows((list) => (list.length > 1 ? list.filter((x) => x.key !== r.key) : [emptyRow()]))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                {r.showStock ? (
                  <div className="mt-2 grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2 border-t border-border pt-2">
                    <Select aria-label="Bahan yang stoknya dipotong" value={r.ingredient_id} onChange={(e) => setRow(r.key, { ingredient_id: e.target.value })}>
                      <option value="">Tidak memotong stok</option>
                      {r.ingredient_id && !ingredients.some((i) => i.id === r.ingredient_id) && <option value={r.ingredient_id}>(bahan tidak tersedia)</option>}
                      {ingredients.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name}
                        </option>
                      ))}
                    </Select>
                    <Input aria-label="Jumlah bahan per pilihan" inputMode="decimal" placeholder="Jumlah" disabled={!r.ingredient_id} value={r.ingredient_qty} onChange={(e) => setRow(r.key, { ingredient_qty: e.target.value })} />
                  </div>
                ) : (
                  <button type="button" className="mt-1.5 px-1 text-xs font-medium text-primary hover:underline" onClick={() => setRow(r.key, { showStock: true })}>
                    + Potong stok bahan saat dipilih
                  </button>
                )}
                {rowError && <p className="mt-1.5 px-1 text-xs font-medium text-destructive">{rowError}</p>}
              </li>
            );
          })}
        </ul>
        <Button type="button" variant="outline" className="self-start" onClick={() => addRow()}>
          <Plus className="h-4 w-4" /> Tambah pilihan
        </Button>
        {errors.options && <p className="text-xs font-medium text-destructive">{errors.options}</p>}
      </section>

      <section ref={productsRef} className="flex scroll-mt-4 flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Dipakai di produk</h3>
            <p className="text-xs text-muted-foreground">Grup hanya muncul di kasir untuk produk yang dicentang.</p>
          </div>
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{itemIds.size} produk dipilih</span>
        </div>
        {products.length === 0 ? (
          <p className="rounded-xl bg-muted/60 px-3 py-2.5 text-sm text-muted-foreground">Belum ada produk. Tambahkan produk dulu di menu Produk.</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border">
            <div className="flex items-center gap-2 border-b border-border bg-muted/30 p-2">
              <div className="relative min-w-0 flex-1">
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input aria-label="Cari produk" placeholder="Cari produk atau kategori…" className="h-9 pl-9" value={productQuery} onChange={(e) => setProductQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
              </div>
              <Button type="button" size="sm" variant="ghost" className="shrink-0" disabled={shownProducts.length === 0} onClick={toggleAllShown}>
                {allShownSelected ? "Batalkan semua" : q ? "Pilih semua hasil" : "Pilih semua"}
              </Button>
            </div>
            <ul className="max-h-64 divide-y divide-border overflow-y-auto overscroll-contain">
              {shownProducts.length === 0 ? (
                <li className="px-3 py-4 text-center text-sm text-muted-foreground">Tidak ada produk yang cocok.</li>
              ) : (
                shownProducts.map((p) => (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50">
                      <input type="checkbox" className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]" checked={itemIds.has(p.id)} onChange={() => toggleProduct(p.id)} />
                      <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
                      {p.category && <span className="shrink-0 text-xs text-muted-foreground">{p.category}</span>}
                    </label>
                  </li>
                ))
              )}
            </ul>
          </div>
        )}
      </section>
    </form>
  );

  const previewPanel = (
    <aside className="lg:sticky lg:top-0 lg:self-start">
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/30 p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Tampilan di kasir</p>
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3">
          <SectionHeader
            title={name.trim() || "Nama grup"}
            required={needed > 0}
            done={needed > 0 && pickedCount >= needed}
            rule={!single && pickedCount > 0 ? `${ruleText(rules)} · ${pickedCount} dipilih` : needed > 0 ? ruleText(rules) : `Opsional · ${ruleText(rules)}`}
          />
          {previewRows.length === 0 ? (
            <p className="py-3 text-center text-xs text-muted-foreground">Pilihan yang diisi muncul di sini.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {previewRows.map((r) => (
                <OptionRow
                  key={r.key}
                  kind={single ? "radio" : "checkbox"}
                  selected={preview.includes(r.key)}
                  dimmed={!single && pickedCount >= max && !preview.includes(r.key)}
                  label={r.name.trim()}
                  price={adjustmentText(r.negative ? -r.price : r.price)}
                  onClick={() => togglePreview(r.key)}
                />
              ))}
            </div>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Coba ketuk pilihan di atas — aturannya sama seperti di kasir.</p>
        {itemIds.size === 0 && (
          <p className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning">Belum dipasang ke produk — grup ini belum muncul di kasir.</p>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <Modal
        open
        onClose={() => (dirty ? setConfirmClose(true) : onClose())}
        title={group || groupId ? "Ubah Grup Pilihan" : "Grup Pilihan Baru"}
        description={group ? `${group.name} · dipakai di ${initialItems.size} produk` : "Contoh: Level Pedas (wajib, pilih 1) atau Topping (boleh beberapa)"}
        className="sm:max-w-5xl"
        bodyClassName="flex flex-col overflow-hidden p-0"
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-8">
            {form}
            {previewPanel}
          </div>
        </div>
        <footer className="flex shrink-0 flex-col gap-3 border-t border-border bg-muted/30 px-5 py-3">
          {serverError && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {serverError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => (dirty ? setConfirmClose(true) : onClose())}>
              Batal
            </Button>
            <Button type="submit" form="modifier-group-form" disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan"}
            </Button>
          </div>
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

function ChoiceCard({ name, checked, onChange, title, hint }: { name: string; checked: boolean; onChange: () => void; title: string; hint: string }) {
  return (
    <label
      className={cn(
        "flex cursor-pointer flex-col gap-0.5 rounded-xl border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
        checked ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:border-primary/50",
      )}
    >
      <input type="radio" name={name} className="sr-only" checked={checked} onChange={onChange} />
      <span className="text-sm font-medium">{title}</span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </label>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm">{label}</span>
      <div className="flex items-center rounded-full border border-input bg-card">
        <button type="button" aria-label={`Kurangi ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))} className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-40">
          <Minus className="h-3.5 w-3.5" />
        </button>
        <input
          aria-label={label}
          inputMode="numeric"
          className="w-8 bg-transparent text-center text-sm font-semibold tabular-nums outline-none"
          value={value}
          onChange={(e) => onChange(Math.max(min, Math.min(max, digits(e.target.value))))}
        />
        <button type="button" aria-label={`Tambah ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-40">
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
