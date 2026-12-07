"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search, ShoppingBag, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ProductGrid } from "@/components/product-grid";
import { ProductViewToggle } from "@/components/pos/product-view-toggle";
import { CartItemRow } from "@/components/cart-item-row";
import { CategoryChips } from "@/components/pos/category-chips";
import { ItemOptionsModal, needsOptions } from "@/components/pos/item-options-modal";
import { addCartLine, countCartItems, isCommissionable, setCartLineQuantity, setCartLineStaff, type CartItem } from "@/lib/cart-lines";
import { cartSubtotal } from "@/lib/stores/cart-store";
import { decimal } from "@/lib/money";
import { formatCurrency } from "@/lib/format";
import type { CatalogItem, Category } from "@/lib/types";

// Tambah item ke order yang ditahan / open bill: katalog (cari + kategori) di
// kiri, daftar tambahan di kanan, lalu simpan sekaligus ke bill.
export function AddItemsModal({
  open,
  onClose,
  orderLabel,
  catalogItems,
  categories,
  submitting,
  error,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  orderLabel: string;
  catalogItems: CatalogItem[];
  categories: Category[];
  submitting: boolean;
  error: string | null;
  onSubmit: (lines: CartItem[]) => Promise<boolean>;
}) {
  const [pending, setPending] = useState<CartItem[]>([]);
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [optionsItem, setOptionsItem] = useState<CatalogItem | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) return;
    setPending([]);
    setQuery("");
    setCategoryId(null);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogItems.filter((i) => {
      if (categoryId && i.category_id !== categoryId) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        (i.sku ?? "").toLowerCase().includes(q) ||
        (i.barcode ?? "").toLowerCase().includes(q)
      );
    });
  }, [catalogItems, query, categoryId]);

  const categoryNames = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of catalogItems) {
      if (item.category_id) counts.set(item.category_id, (counts.get(item.category_id) ?? 0) + 1);
    }
    return counts;
  }, [catalogItems]);
  const thumbs = useMemo(
    () => new Map(catalogItems.map((i) => [i.id, { categoryId: i.category_id, imageUrl: i.image_url }])),
    [catalogItems],
  );
  const pendingQuantities = useMemo(() => {
    const totals = new Map<string, number>();
    for (const line of pending) totals.set(line.item_id, decimal(totals.get(line.item_id) ?? 0).plus(line.quantity).toNumber());
    return totals;
  }, [pending]);

  const pendingCount = countCartItems(pending);

  function handleAdd(item: CatalogItem) {
    if (needsOptions(item)) setOptionsItem(item);
    else {
      setPending((p) =>
        addCartLine(p, { item_id: item.id, name: item.name, unit_price: Number(item.base_price), unit: item.unit, commissionable: isCommissionable(item) }),
      );
    }
  }

  async function submit() {
    if (pending.length === 0) return;
    if (await onSubmit(pending)) setPending([]);
  }

  return (
    <>
      <Modal
        open={open}
        onClose={() => !submitting && onClose()}
        title="Tambah item"
        description={`Ke ${orderLabel}`}
        className="sm:max-w-2xl md:h-[min(52rem,calc(100dvh-2rem))] md:max-h-[calc(100dvh-2rem)] md:max-w-6xl"
        bodyClassName="p-0 md:overflow-hidden"
      >
        <div className="flex min-h-0 flex-col md:h-full md:flex-row">
          {/* Katalog */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-4 md:overflow-y-auto md:overscroll-contain">
            <div className="flex flex-col gap-2">
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search
                    aria-hidden
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    ref={searchRef}
                    type="search"
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Cari produk, SKU, atau barcode…"
                    aria-label="Cari produk"
                    className="h-10 w-full rounded-xl border border-input bg-card pl-9 pr-10 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        searchRef.current?.focus();
                      }}
                      aria-label="Hapus pencarian"
                      className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <ProductViewToggle size="sm" />
              </div>
              {categories.length > 0 && (
                <CategoryChips
                  categories={categories}
                  activeCategoryId={categoryId}
                  onSelect={setCategoryId}
                  counts={categoryCounts}
                  totalCount={catalogItems.length}
                />
              )}
            </div>
            <ProductGrid
              items={filtered}
              onAdd={handleAdd}
              cartQuantities={pendingQuantities}
              categoryNames={categoryNames}
              onResetFilters={
                query || categoryId
                  ? () => {
                      setQuery("");
                      setCategoryId(null);
                    }
                  : undefined
              }
            />
          </div>

          {/* Tambahan */}
          <aside className="flex min-h-0 shrink-0 flex-col border-t border-border bg-muted/30 md:w-[22rem] md:border-l md:border-t-0">
            <div className="flex items-center justify-between px-4 pb-2 pt-4">
              <p className="text-sm font-semibold">Item tambahan</p>
              {pending.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPending([])}
                  className="text-xs font-medium text-muted-foreground hover:text-destructive"
                >
                  Kosongkan
                </button>
              )}
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-4 pb-3">
              {pending.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center text-sm text-muted-foreground">
                  <ShoppingBag aria-hidden className="h-8 w-8 text-muted-foreground/50" />
                  Ketuk produk untuk menambahkannya ke order.
                </div>
              ) : (
                pending.map((item) => (
                  <CartItemRow
                    key={item.line_key}
                    item={item}
                    thumb={thumbs.get(item.item_id)}
                    onIncrease={() => setPending((p) => setCartLineQuantity(p, item.line_key, item.quantity + 1))}
                    onDecrease={() => setPending((p) => setCartLineQuantity(p, item.line_key, item.quantity - 1))}
                    onQuantityChange={(quantity) => setPending((p) => setCartLineQuantity(p, item.line_key, quantity))}
                    onRemove={() => setPending((p) => setCartLineQuantity(p, item.line_key, 0))}
                    onStaffChange={(staffId) => setPending((p) => setCartLineStaff(p, item.line_key, staffId))}
                  />
                ))
              )}
            </div>
            <div className="flex flex-col gap-2 border-t border-border bg-card p-4">
              {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
              <div className="flex items-baseline justify-between text-sm">
                <span className="text-muted-foreground">
                  Subtotal tambahan{pending.length > 0 ? ` · ${pendingCount} barang` : ""}
                </span>
                <span className="font-semibold tabular-nums">{formatCurrency(cartSubtotal(pending))}</span>
              </div>
              <Button
                size="lg"
                className="h-12 rounded-xl"
                disabled={pending.length === 0 || submitting}
                onClick={() => void submit()}
              >
                {submitting ? (
                  "Menyimpan..."
                ) : (
                  <>
                    <Plus className="h-5 w-5" />
                    Tambahkan ke order
                  </>
                )}
              </Button>
            </div>
          </aside>
        </div>
      </Modal>
      <ItemOptionsModal
        item={optionsItem}
        onClose={() => setOptionsItem(null)}
        onAdd={(line) => {
          setPending((p) => addCartLine(p, line));
          setOptionsItem(null);
        }}
      />
    </>
  );
}
