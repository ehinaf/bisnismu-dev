"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatQuantity, parseQuantity } from "@/lib/stock";
import { toast } from "@/lib/stores/toast-store";
import type { InventoryRow, ItemDetail, Outlet } from "@/lib/types";

interface Line {
  item_id: string;
  variant_id?: string;
  quantity: number;
  label: string;
  unit: string;
}

const lineKey = (line: Pick<Line, "item_id" | "variant_id">) => `${line.item_id}:${line.variant_id ?? ""}`;

export function TransferFormModal({
  outlets,
  items,
  defaultOutletId,
  onSaved,
  onClose,
}: {
  outlets: Outlet[];
  /** Hanya item yang melacak stok. */
  items: ItemDetail[];
  defaultOutletId: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [from, setFrom] = useState(defaultOutletId);
  const [to, setTo] = useState("");
  const [stock, setStock] = useState<InventoryRow[]>([]);
  const [itemId, setItemId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Stok outlet asal: sumber pilihan varian sekaligus jumlah yang tersedia.
  useEffect(() => {
    setStock([]);
    if (!from) return;
    let active = true;
    apiClient
      .get<InventoryRow[]>(`/inventory?outlet_id=${from}`)
      .then((rows) => active && setStock(rows))
      .catch((err) => active && setError(err instanceof ApiError ? err.message : "Gagal memuat stok outlet asal."));
    return () => {
      active = false;
    };
  }, [from]);

  const variantRows = stock.filter((r) => r.item_id === itemId && r.variant_id);
  const row = stock.find((r) => r.item_id === itemId && (r.variant_id ?? "") === variantId);

  function addLine() {
    setError(null);
    const item = items.find((i) => i.id === itemId);
    const qty = parseQuantity(quantity);
    if (!item) return setError("Pilih item yang dipindahkan.");
    if (variantRows.length > 0 && !variantId) return setError("Pilih varian — stok item ini dicatat per varian.");
    if (!(qty > 0)) return setError("Jumlah harus lebih dari 0 (maksimal 3 angka di belakang koma).");
    const variantName = variantRows.find((r) => r.variant_id === variantId)?.variant_name;
    const line: Line = {
      item_id: item.id,
      variant_id: variantId || undefined,
      quantity: qty,
      label: `${item.name}${variantName ? ` · ${variantName}` : ""}`,
      unit: row?.unit_symbol ?? "",
    };
    if (lines.some((l) => lineKey(l) === lineKey(line))) return setError("Item/varian sudah ada di daftar.");
    setLines((current) => [...current, line]);
    setItemId("");
    setVariantId("");
    setQuantity("1");
  }

  async function createTransfer() {
    setError(null);
    if (!from || !to) return setError("Pilih outlet asal dan tujuan.");
    if (lines.length === 0) return setError("Tambahkan minimal satu item.");
    setSaving(true);
    try {
      await apiClient.post("/inventory/transfers", {
        from_outlet_id: from,
        to_outlet_id: to,
        items: lines.map(({ item_id, variant_id, quantity }) => ({ item_id, variant_id, quantity })),
      });
      toast.success("Draf transfer dibuat.");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal membuat transfer.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Transfer Stok Baru"
      description="Disimpan sebagai draf — stok asal baru berkurang saat dikirim"
      className="sm:max-w-2xl"
      bodyClassName="flex flex-col overflow-hidden p-0"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-5">
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="transfer-from">Dari outlet</Label>
            <Select
              id="transfer-from"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                if (e.target.value === to) setTo("");
                // Item & jumlah tersedia tergantung outlet asal.
                setItemId("");
                setVariantId("");
              }}
            >
              <option value="">Pilih outlet</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          </div>
          <ArrowRight aria-hidden className="mb-3 hidden h-4 w-4 text-muted-foreground sm:block" />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="transfer-to">Ke outlet</Label>
            <Select id="transfer-to" value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Pilih outlet</option>
              {outlets
                .filter((o) => o.id !== from)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="transfer-item">Item</Label>
              <Select
                id="transfer-item"
                value={itemId}
                onChange={(e) => {
                  setItemId(e.target.value);
                  setVariantId("");
                }}
              >
                <option value="">Pilih item</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="transfer-variant">Varian</Label>
              <Select
                id="transfer-variant"
                value={variantId}
                onChange={(e) => setVariantId(e.target.value)}
                disabled={variantRows.length === 0}
              >
                <option value="">{variantRows.length ? "Pilih varian" : "Tidak ada varian"}</option>
                {variantRows.map((r) => (
                  <option key={r.id} value={r.variant_id ?? ""}>
                    {r.variant_name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-[8rem_minmax(0,1fr)] items-end gap-3 sm:grid-cols-[8rem_minmax(0,1fr)_auto]">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="transfer-qty">Jumlah</Label>
              <Input
                id="transfer-qty"
                inputMode="decimal"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </div>
            <p className="pb-2.5 text-sm text-muted-foreground">
              {row
                ? `Tersedia ${formatQuantity(row.quantity_on_hand)}${row.unit_symbol ? ` ${row.unit_symbol}` : ""}`
                : ""}
            </p>
            <Button type="submit" variant="outline" className="col-span-2 sm:col-span-1">
              <Plus className="h-4 w-4" /> Tambah item
            </Button>
          </div>
        </form>

        {lines.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground">Belum ada item yang dipindahkan.</p>
        ) : (
          <ul className="shrink-0 divide-y divide-border rounded-xl border border-border">
            {lines.map((line) => (
              <li key={lineKey(line)} className="flex items-center gap-3 py-2 pl-3 pr-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium">{line.label}</span>
                <span className="font-semibold tabular-nums">
                  {formatQuantity(line.quantity)} {line.unit}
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
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="button" disabled={saving} onClick={() => void createTransfer()}>
            {saving ? "Menyimpan..." : "Simpan draf"}
          </Button>
        </div>
      </footer>
    </Modal>
  );
}
