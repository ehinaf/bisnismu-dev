"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { addMoney, multiplyMoney, roundRupiah } from "@/lib/money";
import type { DraftLine } from "@/lib/purchases";
import { parseQuantity } from "@/lib/stock";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { ItemDetail, ItemVariant, Outlet, Supplier } from "@/lib/types";

const lineKey = (line: Pick<DraftLine, "item_id" | "variant_id">) => `${line.item_id}:${line.variant_id ?? ""}`;
/** Jumlah baris untuk hitung total; isian yang belum terbaca dihitung 0. */
const lineQuantity = (line: DraftLine) => parseQuantity(line.quantity) || 0;

export function PurchaseOrderFormModal({
  outlets,
  suppliers,
  items,
  defaultOutletId,
  initialLines,
  onSaved,
  onClose,
}: {
  outlets: Outlet[];
  suppliers: Supplier[];
  /** Hanya item yang melacak stok. */
  items: ItemDetail[];
  defaultOutletId: string;
  /** Baris yang sudah terisi, mis. dari usulan restok di halaman Stok. */
  initialLines?: DraftLine[];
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
  const [lines, setLines] = useState<DraftLine[]>(initialLines ?? []);
  const [confirmClose, setConfirmClose] = useState(false);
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
    const line: DraftLine = {
      item_id: item.id,
      variant_id: variant?.id,
      quantity: quantity.trim(),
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
    const broken = lines.find((l) => !(parseQuantity(l.quantity) > 0) || l.unit_cost <= 0);
    if (broken) return setError(`Isi jumlah (lebih dari 0) dan HPP untuk ${broken.label}.`);
    setSaving(true);
    try {
      await apiClient.post("/procurement/purchase-orders", {
        outlet_id: outletId,
        supplier_id: supplierId || undefined,
        items: lines.map((line) => ({
          item_id: line.item_id,
          variant_id: line.variant_id,
          quantity_ordered: parseQuantity(line.quantity),
          unit_cost: line.unit_cost,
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

  const total = addMoney(...lines.map((l) => multiplyMoney(l.unit_cost, lineQuantity(l))));

  function updateLine(key: string, patch: Partial<DraftLine>) {
    setError(null);
    setLines((current) => current.map((l) => (lineKey(l) === key ? { ...l, ...patch } : l)));
  }

  function requestClose() {
    if (saving) return;
    if (lines.length > 0) setConfirmClose(true);
    else onClose();
  }

  return (
    <>
      <Modal
        open
        onClose={requestClose}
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
            // Baris sudah terisi → daftarnya yang dilihat dulu, formulir tambah menyusul.
            className={cn(
              "flex shrink-0 flex-col gap-3 rounded-xl border border-border bg-muted/30 p-3",
              initialLines && "order-last",
            )}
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

          {initialLines && (
            <p className="text-xs text-muted-foreground">
              Jumlah diusulkan sampai 2× batas minimum, HPP diambil dari katalog. Sesuaikan sebelum disimpan.
            </p>
          )}

          {lines.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground">Belum ada item di PO ini.</p>
          ) : (
            <ul className="shrink-0 divide-y divide-border rounded-xl border border-border">
              {lines.map((line) => {
                const key = lineKey(line);
                return (
                  <li
                    key={key}
                    className="grid grid-cols-[5rem_minmax(0,1fr)_2.25rem] items-center gap-2 py-2 pl-3 pr-2 text-sm sm:grid-cols-[minmax(0,1fr)_5rem_8rem_7rem_2.25rem]"
                  >
                    <span className="col-span-2 min-w-0 truncate font-medium sm:col-span-1">{line.label}</span>
                    <Input
                      aria-label={`Jumlah ${line.label}`}
                      inputMode="decimal"
                      value={line.quantity}
                      onChange={(e) => updateLine(key, { quantity: e.target.value })}
                      aria-invalid={!(parseQuantity(line.quantity) > 0)}
                      className={cn(
                        "col-start-1 text-right tabular-nums sm:col-start-auto",
                        !(parseQuantity(line.quantity) > 0) && "border-destructive",
                      )}
                    />
                    <MoneyInput
                      aria-label={`HPP per unit ${line.label}`}
                      placeholder="HPP"
                      value={line.unit_cost}
                      onValueChange={(unit_cost) => updateLine(key, { unit_cost })}
                      aria-invalid={line.unit_cost <= 0}
                      className={cn("min-w-0 text-right tabular-nums", line.unit_cost <= 0 && "border-destructive")}
                    />
                    <span className="col-span-3 text-right font-semibold tabular-nums sm:col-span-1">
                      {formatCurrency(multiplyMoney(line.unit_cost, lineQuantity(line)))}
                    </span>
                    <button
                      type="button"
                      aria-label={`Hapus ${line.label}`}
                      onClick={() => setLines((current) => current.filter((l) => lineKey(l) !== key))}
                      className="col-start-3 row-start-1 flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive sm:col-start-5"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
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
              Total{" "}
              <span className="text-base font-semibold tabular-nums text-foreground">{formatCurrency(total)}</span>
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={requestClose}>
                Batal
              </Button>
              <Button type="button" disabled={saving} onClick={() => void createOrder()}>
                {saving ? "Menyimpan..." : "Simpan draf"}
              </Button>
            </div>
          </div>
        </footer>
      </Modal>
      <ConfirmDialog
        open={confirmClose}
        title="Buang draf PO?"
        description="Purchase order ini belum disimpan."
        confirmLabel="Buang"
        destructive
        onConfirm={onClose}
        onClose={() => setConfirmClose(false)}
      />
    </>
  );
}
