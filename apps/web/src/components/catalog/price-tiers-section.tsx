"use client";

import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { toast } from "@/lib/stores/toast-store";
import type { ItemVariant, PriceTier } from "@/lib/types";

interface FormState {
  id: string | null;
  variant_id: string;
  min_qty: string;
  max_qty: string;
  price: number;
}

const QUANTITY = /^\d+(\.\d{1,3})?$/;
const normalize = (text: string) => text.trim().replace(",", ".");
const quantityLabel = (value: string) => Number(value).toLocaleString("id-ID", { maximumFractionDigits: 3 });

// Harga grosir: harga satuan berubah mulai jumlah tertentu, dihitung server per baris keranjang.
export function PriceTiersSection({ itemId, onCountChange }: { itemId: string; onCountChange?: (count: number) => void }) {
  const [tiers, setTiers] = useState<PriceTier[] | null>(null);
  const [variants, setVariants] = useState<ItemVariant[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PriceTier | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [rows, options] = await Promise.all([
        apiClient.get<PriceTier[]>(`/catalog/items/${itemId}/price-tiers`),
        apiClient.get<ItemVariant[]>(`/catalog/items/${itemId}/variants`),
      ]);
      setTiers(rows);
      setVariants(options);
      onCountChange?.(rows.length);
      return options;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat harga grosir.");
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- callback inline dari induk
  }, [itemId]);

  useEffect(() => {
    setTiers(null);
    void load();
  }, [load]);

  const variantName = (id: string | null) => (id ? (variants.find((v) => v.id === id)?.name ?? "(varian dihapus)") : null);

  async function openCreate() {
    setFormError(null);
    // Varian bisa saja baru ditambahkan di bagian atas form.
    const options = await load();
    setForm({ id: null, variant_id: options[0]?.id ?? "", min_qty: "", max_qty: "", price: 0 });
  }

  function openEdit(tier: PriceTier) {
    setFormError(null);
    setForm({
      id: tier.id,
      variant_id: tier.variant_id ?? "",
      min_qty: String(Number(tier.min_qty)),
      max_qty: tier.max_qty === null ? "" : String(Number(tier.max_qty)),
      price: Number(tier.price),
    });
  }

  async function handleSubmit() {
    if (!form) return;
    setFormError(null);
    const min = normalize(form.min_qty);
    const max = normalize(form.max_qty);
    if (!QUANTITY.test(min) || Number(min) <= 0) return setFormError("Isi jumlah minimal (lebih dari 0).");
    if (max && (!QUANTITY.test(max) || Number(max) < Number(min))) {
      return setFormError("Jumlah maksimal tidak boleh lebih kecil dari jumlah minimal.");
    }
    if (form.price <= 0) return setFormError("Isi harga satuan.");

    const body = { min_qty: Number(min), max_qty: max ? Number(max) : null, price: form.price };
    setSaving(true);
    try {
      const base = `/catalog/items/${itemId}/price-tiers`;
      if (form.id) await apiClient.patch(`${base}/${form.id}`, body);
      else await apiClient.post(base, { ...body, ...(form.variant_id ? { variant_id: form.variant_id } : {}) });
      toast.success("Harga grosir disimpan.");
      setForm(null);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Gagal menyimpan harga grosir.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    setSaving(true);
    try {
      await apiClient.delete(`/catalog/items/${itemId}/price-tiers/${pendingDelete.id}`);
      toast.success("Harga grosir dihapus.");
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menghapus harga grosir.");
    } finally {
      setPendingDelete(null);
      setSaving(false);
    }
  }

  function rangeLabel(tier: PriceTier) {
    const range = tier.max_qty === null ? `Beli ${quantityLabel(tier.min_qty)} atau lebih` : `Beli ${quantityLabel(tier.min_qty)}–${quantityLabel(tier.max_qty)}`;
    const variant = variantName(tier.variant_id);
    return variant ? `${variant} · ${range}` : range;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          Mis. beli 12 ke atas harga Rp 4.500/pcs. Bila beberapa aturan cocok, jumlah minimal terbesar yang dipakai.
        </p>
        <Button type="button" size="sm" variant="outline" onClick={() => void openCreate()} className="shrink-0">
          <Plus className="h-4 w-4" /> Harga
        </Button>
      </div>

      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : tiers === null ? (
        <SkeletonRegion label="Memuat harga grosir"><SkeletonRows rows={2} className="rounded-lg border border-border bg-card" /></SkeletonRegion>
      ) : tiers.length === 0 ? (
        <p className="text-sm text-muted-foreground">Belum ada harga grosir — semua jumlah memakai harga normal.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {tiers.map((tier) => (
            <li key={tier.id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{rangeLabel(tier)}</p>
                <p className="text-xs text-muted-foreground">{formatCurrency(tier.price)} / item</p>
              </div>
              <Button type="button" size="sm" variant="ghost" onClick={() => openEdit(tier)} aria-label={`Ubah harga ${rangeLabel(tier)}`}>
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setPendingDelete(tier)} aria-label={`Hapus harga ${rangeLabel(tier)}`}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.id ? "Ubah Harga Grosir" : "Harga Grosir Baru"}>
        {form && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmit();
            }}
          >
            {variants.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tier-variant">Varian</Label>
                <Select id="tier-variant" value={form.variant_id} disabled={!!form.id} onChange={(e) => setForm({ ...form, variant_id: e.target.value })}>
                  {form.id && !variants.some((v) => v.id === form.variant_id) && <option value={form.variant_id}>(tidak tersedia)</option>}
                  {variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tier-min">Jumlah minimal</Label>
                <Input id="tier-min" autoFocus inputMode="decimal" placeholder="mis. 12" value={form.min_qty} onChange={(e) => setForm({ ...form, min_qty: e.target.value })} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tier-max">Sampai (opsional)</Label>
                <Input id="tier-max" inputMode="decimal" placeholder="Tanpa batas" value={form.max_qty} onChange={(e) => setForm({ ...form, max_qty: e.target.value })} />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tier-price">Harga satuan (Rp)</Label>
              <MoneyInput id="tier-price" placeholder="0" value={form.price} onValueChange={(price) => setForm({ ...form, price })} />
              <p className="text-xs text-muted-foreground">Menggantikan harga normal; potongan atau tambahan dari pilihan tambahan tetap dihitung.</p>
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
        title="Hapus harga grosir?"
        description={`${pendingDelete ? rangeLabel(pendingDelete) : ""} kembali memakai harga normal. Riwayat penjualan tidak berubah.`}
        confirmLabel="Hapus"
        destructive
        busy={saving}
        onConfirm={() => void handleDelete()}
        onClose={() => setPendingDelete(null)}
      />
    </div>
  );
}
