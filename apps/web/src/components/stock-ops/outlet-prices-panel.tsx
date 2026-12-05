"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, SearchX, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, DataTableSkeleton, ResultCount, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { addMoney, subtractMoney } from "@/lib/money";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { CatalogItem, ItemVariant, OutletItemPrice } from "@/lib/types";

export function OutletPricesPanel() {
  const outlet = useActiveOutlet();
  const [prices, setPrices] = useState<OutletItemPrice[]>([]);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState<{ row: OutletItemPrice | null } | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!outlet) return;
    const request = ++latest.current;
    setError(null);
    try {
      const [priceList, itemList] = await Promise.all([
        apiClient.get<OutletItemPrice[]>(`/inventory/outlet-prices?outlet_id=${outlet.id}`),
        apiClient.get<CatalogItem[]>("/catalog/items"),
      ]);
      if (request !== latest.current) return;
      setPrices(priceList);
      setItems(itemList.filter((i) => i.variant_count > 0));
    } catch (err) {
      if (request === latest.current) setError(err instanceof ApiError ? err.message : "Gagal memuat harga outlet.");
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [outlet]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const q = query.trim().toLowerCase();
  const visible = prices.filter((p) => !q || `${p.item.name} ${p.variant.name}`.toLowerCase().includes(q));
  const newPrice = (size?: "sm") => (
    <Button size={size} disabled={!outlet || items.length === 0} onClick={() => setEditor({ row: null })}>
      <Plus className="h-4 w-4" /> Atur Harga
    </Button>
  );

  const columns: Array<Column<OutletItemPrice>> = [
    {
      key: "name",
      header: "Produk · varian",
      cell: (p) => (
        <span className="block">
          <span className="font-medium">{p.item.name}</span>
          <span className="text-muted-foreground"> · {p.variant.name}</span>
        </span>
      ),
    },
    {
      key: "base",
      header: "Harga dasar produk",
      align: "right",
      cell: (p) => <span className="text-muted-foreground">{formatCurrency(p.item.base_price)}</span>,
    },
    {
      key: "price",
      header: `Harga di ${outlet?.name ?? "outlet"}`,
      align: "right",
      cell: (p) => <span className="font-semibold">{formatCurrency(p.price)}</span>,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          Harga khusus varian untuk {outlet?.name ?? "outlet aktif"}. Varian tanpa harga khusus memakai harga normal.
        </p>
        {newPrice()}
      </div>
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <DataTableSkeleton label="Memuat harga outlet" rows={4} />
      ) : prices.length === 0 ? (
        !error && (
          <EmptyState
            icon={Tags}
            title="Belum ada harga khusus"
            description={
              items.length
                ? "Semua varian di outlet ini memakai harga normal."
                : "Harga outlet berlaku per varian. Tambahkan varian di menu Produk lebih dulu."
            }
            action={items.length ? newPrice("sm") : undefined}
          />
        )
      ) : (
        <>
          <SearchInput
            value={query}
            onChange={setQuery}
            label="Cari harga"
            placeholder="Cari produk atau varian…"
            className="w-full xl:w-[26rem]"
          />
          {visible.length === 0 ? (
            <EmptyState icon={SearchX} title="Tidak ada yang cocok" description="Ubah kata kunci." />
          ) : (
            <DataTable
              label="Daftar harga outlet"
              columns={columns}
              rows={visible}
              rowKey={(p) => p.variant_id}
              rowLabel={(p) => `${p.item.name} ${p.variant.name}`}
              onRowClick={(row) => setEditor({ row })}
              mobile={(p) => (
                <span className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-medium">
                    {p.item.name} · {p.variant.name}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(p.price)}</span>
                </span>
              )}
              footer={<ResultCount shown={visible.length} total={prices.length} noun="harga khusus" />}
            />
          )}
        </>
      )}

      {editor && outlet && (
        <PriceModal
          outlet={outlet}
          items={items}
          prices={prices}
          row={editor.row}
          onSaved={() => void load()}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}

function PriceModal({
  outlet,
  items,
  prices,
  row,
  onSaved,
  onClose,
}: {
  outlet: { id: string; name: string };
  /** Produk yang punya varian. */
  items: CatalogItem[];
  prices: OutletItemPrice[];
  /** null = tambah harga baru. */
  row: OutletItemPrice | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [itemId, setItemId] = useState(row?.item_id ?? "");
  const [variantId, setVariantId] = useState(row?.variant_id ?? "");
  const [variants, setVariants] = useState<ItemVariant[]>([]);
  const [price, setPrice] = useState(Number(row?.price ?? 0));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setVariants([]);
    if (!itemId) return;
    let active = true;
    apiClient
      .get<ItemVariant[]>(`/catalog/items/${itemId}/variants`)
      .then((result) => active && setVariants(result.filter((v) => v.is_active)))
      .catch(() => active && setError("Gagal memuat varian."));
    return () => {
      active = false;
    };
  }, [itemId]);

  const item = items.find((i) => i.id === itemId);
  const variant = variants.find((v) => v.id === variantId);
  const basePrice = item?.base_price ?? row?.item.base_price;
  const normal = variant && basePrice !== undefined ? addMoney(basePrice, variant.price_adjustment) : null;

  async function handleSubmit() {
    setError(null);
    if (!itemId || !variantId) return setError("Pilih produk dan varian.");
    if (price <= 0) return setError("Isi harga outlet.");
    setSaving(true);
    try {
      await apiClient.put("/inventory/outlet-prices", {
        outlet_id: outlet.id,
        item_id: itemId,
        variant_id: variantId,
        price,
      });
      toast.success("Harga outlet disimpan.");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan harga outlet.");
    } finally {
      setSaving(false);
    }
  }

  const difference = normal !== null && price > 0 ? subtractMoney(price, normal) : null;

  return (
    <Modal open onClose={onClose} title={row ? "Ubah Harga Outlet" : "Atur Harga Outlet"} description={outlet.name}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        {row ? (
          <p className="rounded-xl bg-muted px-3 py-2 text-sm font-medium">
            {row.item.name} · {row.variant.name}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="price-item">Produk</Label>
              <Select
                id="price-item"
                value={itemId}
                onChange={(e) => {
                  setItemId(e.target.value);
                  setVariantId("");
                  setPrice(0);
                }}
              >
                <option value="">Pilih produk</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="price-variant">Varian</Label>
              <Select
                id="price-variant"
                value={variantId}
                disabled={variants.length === 0}
                onChange={(e) => {
                  setVariantId(e.target.value);
                  setPrice(Number(prices.find((p) => p.variant_id === e.target.value)?.price ?? 0));
                }}
              >
                <option value="">Pilih varian</option>
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="outlet-price">Harga di outlet ini (Rp)</Label>
          <MoneyInput
            id="outlet-price"
            autoFocus={!!row}
            placeholder="0"
            className="h-12 text-lg font-semibold"
            value={price}
            onValueChange={setPrice}
          />
          {normal !== null && (
            <p className="text-xs text-muted-foreground">
              Harga normal {formatCurrency(normal)}
              {difference !== null && difference !== 0 && (
                <span className={cn("font-medium", difference > 0 ? "text-success" : "text-destructive")}>
                  {" "}
                  · selisih {difference > 0 ? "+" : "−"}
                  {formatCurrency(Math.abs(difference))}
                </span>
              )}
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Menyimpan..." : "Simpan harga"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
