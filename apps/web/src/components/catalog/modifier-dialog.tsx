"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { toast } from "@/lib/stores/toast-store";
import type { ModifierDetail, ModifierGroupDetail } from "@/lib/types";

export interface IngredientOption {
  id: string;
  name: string;
}

export function ModifierDialog({
  group,
  modifier,
  ingredients,
  onClose,
  onSaved,
}: {
  group: ModifierGroupDetail;
  modifier: ModifierDetail | null;
  ingredients: IngredientOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const initialPrice = Number(modifier?.price_adjustment ?? 0);
  const [name, setName] = useState(modifier?.name ?? "");
  const [reduces, setReduces] = useState(initialPrice < 0);
  const [price, setPrice] = useState(Math.abs(initialPrice));
  const [ingredientId, setIngredientId] = useState(modifier?.ingredient_item_id ?? "");
  const [qty, setQty] = useState(modifier?.ingredient_qty ? String(Number(modifier.ingredient_qty)) : "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Bahan tersimpan yang sudah tidak memenuhi syarat tetap ditampilkan supaya tidak hilang diam-diam.
  const unavailable = !!ingredientId && !ingredients.some((i) => i.id === ingredientId);

  async function handleSubmit() {
    setError(null);
    if (!name.trim()) return setError("Nama pilihan wajib diisi.");
    const quantity = qty.trim().replace(",", ".");
    if (ingredientId && (!/^\d+(\.\d{1,4})?$/.test(quantity) || Number(quantity) <= 0)) {
      return setError("Isi jumlah bahan yang terpakai (maksimal 4 angka desimal).");
    }
    const body = {
      name: name.trim(),
      price_adjustment: reduces && price > 0 ? -price : price,
      ingredient_item_id: ingredientId || null,
      ingredient_qty: ingredientId ? Number(quantity) : null,
    };
    setSaving(true);
    try {
      const base = `/catalog/modifier-groups/${group.id}/modifiers`;
      if (modifier) await apiClient.patch(`${base}/${modifier.id}`, body);
      // Pilihan baru tanpa bahan tidak perlu mengirim field bahan.
      else await apiClient.post(base, ingredientId ? body : { name: body.name, price_adjustment: body.price_adjustment });
      toast.success(modifier ? `${body.name} diperbarui.` : `${body.name} ditambahkan.`);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan pilihan.");
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={modifier ? "Ubah Pilihan" : `Pilihan baru · ${group.name}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="modifier-name">Nama pilihan</Label>
          <Input id="modifier-name" autoFocus maxLength={100} placeholder="mis. Extra Keju, Pedas Sedang" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="modifier-direction">Pengaruh harga</Label>
            <Select id="modifier-direction" value={reduces ? "minus" : "plus"} onChange={(e) => setReduces(e.target.value === "minus")}>
              <option value="plus">Menambah</option>
              <option value="minus">Mengurangi</option>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="modifier-price">Nominal (Rp)</Label>
            <MoneyInput id="modifier-price" placeholder="0" value={price} onValueChange={setPrice} />
          </div>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="modifier-ingredient">Potong stok bahan (opsional)</Label>
            <Select id="modifier-ingredient" value={ingredientId} onChange={(e) => setIngredientId(e.target.value)}>
              <option value="">Tidak memotong stok</option>
              {unavailable && <option value={ingredientId}>(bahan tidak tersedia)</option>}
              {ingredients.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </Select>
          </div>
          {ingredientId && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="modifier-qty">Jumlah</Label>
              <Input id="modifier-qty" inputMode="decimal" placeholder="1" value={qty} onChange={(e) => setQty(e.target.value)} />
            </div>
          )}
        </div>
        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Menyimpan..." : "Simpan"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
