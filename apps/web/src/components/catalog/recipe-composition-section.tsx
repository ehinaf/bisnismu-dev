"use client";

import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { toast } from "@/lib/stores/toast-store";
import type { CatalogItem, ItemDetail, ItemVariant } from "@/lib/types";

// GET /catalog/items juga mengirim jumlah varian tiap item.
type Candidate = ItemDetail & Partial<Pick<CatalogItem, "variant_count">>;

type Mode = "recipe" | "bundle";

type CompositionLine = {
  id: string;
  item_id: string;
  variant_id: string | null;
  item_name: string;
  variant_name: string | null;
  unit_symbol: string | null;
  quantity: string;
};

type DraftLine = {
  item_id: string;
  variant_id: string;
  quantity: string;
};

type CompositionResponse = {
  id: string;
  ingredient_item_id?: string;
  component_item_id?: string;
  variant_id?: string | null;
  component_variant_id?: string | null;
  quantity_used?: string;
  quantity?: string;
  ingredient_item?: { name: string; unit: { symbol: string } | null };
  component_item?: { name: string; unit: { symbol: string } | null };
  variant?: { name: string } | null;
  component_variant?: { name: string } | null;
};

export function RecipeCompositionSection({
  itemId,
  itemType,
  onCountChange,
  onDirtyChange,
}: {
  itemId: string;
  itemType: ItemDetail["item_type"];
  /** Jumlah baris yang SUDAH tersimpan di server. */
  onCountChange?: (count: number) => void;
  /** true = ada perubahan komposisi yang belum disimpan. */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const mode: Mode = itemType === "bundle" ? "bundle" : "recipe";
  const [lines, setLines] = useState<CompositionLine[]>([]);
  const [items, setItems] = useState<ItemDetail[]>([]);
  const [targetVariants, setTargetVariants] = useState<ItemVariant[]>([]);
  const [componentVariants, setComponentVariants] = useState<ItemVariant[]>([]);
  const [draft, setDraft] = useState<DraftLine>({ item_id: "", variant_id: "", quantity: "1" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    onDirtyChange?.(dirty);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- callback inline dari induk
  }, [dirty]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [catalog, composition] = await Promise.all([
        apiClient.get<Candidate[]>("/catalog/items"),
        apiClient.get<CompositionResponse[]>(`/catalog/items/${itemId}/${mode === "recipe" ? "recipe" : "bundle-components"}`),
      ]);
      // Bahan resep dipotong stoknya saat terjual: hanya produk berstok tanpa varian.
      setItems(
        catalog.filter(
          (candidate) => candidate.id !== itemId && (mode !== "recipe" || (candidate.track_stock && !candidate.variant_count)),
        ),
      );
      setLines(composition.map((line) => ({
        id: line.id,
        item_id: (mode === "recipe" ? line.ingredient_item_id : line.component_item_id) ?? "",
        variant_id: (mode === "recipe" ? line.variant_id : line.component_variant_id) ?? null,
        item_name: line.ingredient_item?.name ?? line.component_item?.name ?? "Item",
        variant_name: mode === "recipe" ? line.variant?.name ?? null : line.component_variant?.name ?? null,
        unit_symbol: line.ingredient_item?.unit?.symbol ?? line.component_item?.unit?.symbol ?? null,
        quantity: (mode === "recipe" ? line.quantity_used : line.quantity) ?? "0",
      })));
      onCountChange?.(composition.length);
      setDirty(false);
      if (mode === "recipe") {
        setTargetVariants(await apiClient.get<ItemVariant[]>(`/catalog/items/${itemId}/variants`));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat komposisi.");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- callback inline dari induk
  }, [itemId, mode]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (mode !== "bundle" || !draft.item_id) {
      setComponentVariants([]);
      setDraft((current) => ({ ...current, variant_id: "" }));
      return;
    }
    let active = true;
    apiClient.get<ItemVariant[]>(`/catalog/items/${draft.item_id}/variants`).then((variants) => {
      if (active) setComponentVariants(variants.filter((variant) => variant.is_active));
    }).catch(() => {
      if (active) setComponentVariants([]);
    });
    return () => {
      active = false;
    };
  }, [draft.item_id, mode]);

  function addLine() {
    if (!draft.item_id || !draft.quantity || Number(draft.quantity) <= 0) return;
    const duplicate = lines.some((line) => line.item_id === draft.item_id && line.variant_id === (draft.variant_id || null));
    if (duplicate) return setError("Komponen yang sama sudah ada.");
    const selected = items.find((candidate) => candidate.id === draft.item_id);
    const selectedVariant = (mode === "recipe" ? targetVariants : componentVariants).find((variant) => variant.id === draft.variant_id);
    setError(null);
    setLines((current) => [...current, {
      id: `${draft.item_id}:${draft.variant_id}`,
      item_id: draft.item_id,
      variant_id: draft.variant_id || null,
      item_name: selected?.name ?? "Item",
      variant_name: selectedVariant?.name ?? null,
      unit_symbol: null,
      quantity: draft.quantity,
    }]);
    setDirty(true);
    setDraft({ item_id: "", variant_id: "", quantity: "1" });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      if (mode === "recipe") {
        await apiClient.put(`/catalog/items/${itemId}/recipe`, {
          lines: lines.map((line) => ({
            ingredient_item_id: line.item_id,
            variant_id: line.variant_id,
            quantity_used: Number(line.quantity),
          })),
        });
      } else {
        await apiClient.put(`/catalog/items/${itemId}/bundle-components`, {
          components: lines.map((line) => ({
            component_item_id: line.item_id,
            variant_id: line.variant_id,
            quantity: Number(line.quantity),
          })),
        });
      }
      toast.success(mode === "recipe" ? "Resep disimpan." : "Komponen paket disimpan.");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan komposisi.");
    } finally {
      setSaving(false);
    }
  }

  const selectableVariants = mode === "recipe" ? targetVariants : componentVariants;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        {mode === "recipe"
          ? "Tiap 1 produk terjual, stok bahan di bawah ini berkurang sesuai jumlahnya. Pilih varian produk bila resepnya berbeda."
          : "Tiap 1 paket terjual, stok produk di bawah ini ikut berkurang."}
      </p>

      {loading ? <SkeletonRegion label="Memuat komposisi"><SkeletonRows rows={2} className="rounded-lg border border-border bg-card" /></SkeletonRegion> : (
        <>
          {lines.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada komposisi.</p> : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {lines.map((line) => (
                <li key={line.id} className="flex items-center gap-3 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {line.item_name}{line.variant_name ? ` · ${line.variant_name}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {line.quantity}{line.unit_symbol ? ` ${line.unit_symbol}` : ""} per item
                    </p>
                  </div>
                  <Button type="button" size="sm" variant="ghost" aria-label={`Hapus ${line.item_name}`} onClick={() => {
                    setLines((current) => current.filter((candidate) => candidate.id !== line.id));
                    setDirty(true);
                  }}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_9rem_auto] sm:items-end">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${mode}-item`}>{mode === "recipe" ? "Bahan" : "Produk komponen"}</Label>
              <Select id={`${mode}-item`} value={draft.item_id} onChange={(event) => setDraft({ item_id: event.target.value, variant_id: "", quantity: draft.quantity })}>
                <option value="">Pilih item</option>
                {items.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${mode}-variant`}>{mode === "recipe" ? "Varian produk" : "Varian komponen"}</Label>
              <Select id={`${mode}-variant`} value={draft.variant_id} onChange={(event) => setDraft({ ...draft, variant_id: event.target.value })} disabled={!selectableVariants.length}>
                <option value="">Semua / tanpa varian</option>
                {selectableVariants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name}</option>)}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${mode}-quantity`}>Jumlah</Label>
              <Input id={`${mode}-quantity`} type="number" min="0.001" step="any" value={draft.quantity} onChange={(event) => setDraft({ ...draft, quantity: event.target.value })} />
            </div>
            <Button type="button" variant="outline" onClick={addLine} className="min-h-10"><Plus className="h-4 w-4" /> Tambah</Button>
          </div>
          {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex items-center justify-end gap-3">
            {dirty && <span className="text-xs font-medium text-warning">Belum disimpan</span>}
            <Button type="button" onClick={save} disabled={saving || !dirty}>
              {saving ? "Menyimpan..." : mode === "recipe" ? "Simpan resep" : "Simpan isi paket"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
