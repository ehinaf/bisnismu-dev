"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { addMoney, multiplyMoney, roundRupiah } from "@/lib/money";
import { formatQuantity, parseQuantity } from "@/lib/stock";
import { toast } from "@/lib/stores/toast-store";
import type { ItemDetail, ItemVariant, Outlet, Supplier } from "@/lib/types";

interface Line {
  item_id: string;
  variant_id?: string;
  quantity_ordered: number;
  unit_cost: number;
  label: string;
}

const lineKey = (line: Pick<Line, "item_id" | "variant_id">) => `${line.item_id}:${line.variant_id ?? ""}`;

export function PurchaseOrderFormModal({
  outlets,
  suppliers,
  items,
  defaultOutletId,
  onSaved,
  onClose,
}: {
  outlets: Outlet[];
  suppliers: Supplier[];
  /** Hanya item yang melacak stok. */
  items: ItemDetail[];
  defaultOutletId: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [outletId, setOutletId] = useState(defaultOutletId);
  const [supplierId, setSupplierId] = useState("");
  const [itemId, setItemId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [variants, setVariants] = useState<ItemVariant[]>([]);
  const [quantity, setQuantity] = useState("1");
  const [unitCost, setUnitCost] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setVariants([]);
    setVariantId("");
    if (!itemId) return;
    let active = true;
    apiClient
      .get<ItemVariant[]>(`/catalog/items/${itemId}/variants`)
      .then((result) => active && setVariants(result.filter((v) => v.is_active)))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [itemId]);

  function chooseItem(id: string) {
    setItemId(id);
    // HPP katalog sebagai isian awal; tetap bisa diganti sesuai nota.
    setUnitCost(roundRupiah(items.find((i) => i.id === id)?.cost_price ?? 0));
  }

  function addLine() {
    setError(null);
    const item = items.find((i) => i.id === itemId);
    const variant = variants.find((v) => v.id === variantId);
    const qty = parseQuantity(quantity);
    if (!item) return setError("Pilih item yang dibeli.");
    if (variants.length > 0 && !variant) return setError("Pilih varian — stok item ini dicatat per varian.");
    if (!(qty > 0)) return setError("Jumlah harus lebih dari 0 (maksimal 3 angka di belakang koma).");
    if (unitCost <= 0) return setError("Isi HPP per unit.");
    const line: Line = {
      item_id: item.id,
      variant_id: variant?.id,
      quantity_ordered: qty,
      unit_cost: unitCost,
      label: `${item.name}${variant ? ` · ${variant.name}` : ""}`,
    };
    if (lines.some((l) => lineKey(l) === lineKey(line))) return setError("Item/varian sudah ada di PO ini.");
    setLines((current) => [...current, line]);
    setItemId("");
    setQuantity("1");
    setUnitCost(0);
  }

  async function createOrder() {
    setError(null);
    if (!outletId) return setError("Pilih outlet tujuan.");
    if (lines.length === 0) return setError("Tambahkan minimal satu item.");
    setSaving(true);
    try {
      await apiClient.post("/procurement/purchase-orders", {
        outlet_id: outletId,
        supplier_id: supplierId || undefined,
        items: lines.map(({ item_id, variant_id, quantity_ordered, unit_cost }) => ({
          item_id,
          variant_id,
          quantity_ordered,
          unit_cost,
        })),
      });
      toast.success("Draf purchase order dibuat.");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal membuat purchase order.");
    } finally {
      setSaving(false);
    }
  }

  const total = addMoney(...lines.map((l) => multiplyMoney(l.unit_cost, l.quantity_ordered)));

  return (
    <Modal
      open
      onClose={onClose}
      title="Purchase Order Baru"
      description="Disimpan sebagai draf — stok baru bertambah saat penerimaan dicatat"
      className="sm:max-w-3xl"
      bodyClassName="flex flex-col overflow-hidden p-0"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="po-outlet">Outlet tujuan</Label>
            <Select id="po-outlet" value={outletId} onChange={(e) => setOutletId(e.target.value)}>
              <option value="">Pilih outlet</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="po-supplier">Supplier (opsional)</Label>
            <Select id="po-supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">Tanpa supplier</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <form
          noValidate
          className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            addLine();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="po-item">Item</Label>
              <Select id="po-item" value={itemId} onChange={(e) => chooseItem(e.target.value)}>
                <option value="">Pilih item</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="po-variant">Varian</Label>
              <Select
                id="po-variant"
                value={variantId}
                onChange={(e) => setVariantId(e.target.value)}
                disabled={!variants.length}
              >
                <option value="">{variants.length ? "Pilih varian" : "Tidak ada varian"}</option>
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-end">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="po-qty">Jumlah</Label>
              <Input id="po-qty" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="po-cost">HPP per unit (Rp)</Label>
              <MoneyInput id="po-cost" placeholder="0" value={unitCost} onValueChange={setUnitCost} />
            </div>
            <Button type="submit" variant="outline" className="col-span-2 sm:col-span-1">
              <Plus className="h-4 w-4" /> Tambah item
            </Button>
          </div>
        </form>

        {lines.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground">Belum ada item di PO ini.</p>
        ) : (
          <ul className="shrink-0 divide-y divide-border rounded-xl border border-border">
            {lines.map((line) => (
              <li key={lineKey(line)} className="flex items-center gap-3 py-2 pl-3 pr-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{line.label}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatQuantity(line.quantity_ordered)} × {formatCurrency(line.unit_cost)}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">
                  {formatCurrency(multiplyMoney(line.unit_cost, line.quantity_ordered))}
                </span>
                <button
                  type="button"
                  aria-label={`Hapus ${line.label}`}
                  onClick={() => setLines((current) => current.filter((l) => lineKey(l) !== lineKey(line)))}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <footer className="flex shrink-0 flex-col gap-3 border-t border-border bg-muted/30 px-5 py-3">
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Total <span className="text-base font-semibold tabular-nums text-foreground">{formatCurrency(total)}</span>
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button type="button" disabled={saving} onClick={() => void createOrder()}>
              {saving ? "Menyimpan..." : "Simpan draf"}
            </Button>
          </div>
        </div>
      </footer>
    </Modal>
  );
}
