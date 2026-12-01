"use client";

import { useEffect, useState } from "react";
import { NotebookPen, ShoppingBag, Trash2, X } from "lucide-react";
import { CartItemRow } from "@/components/cart-item-row";
import { useCartStore } from "@/lib/stores/cart-store";
import { countCartItems } from "@/lib/cart-lines";
import type { CheckoutQuote } from "@/lib/types";

/**
 * `quotedLines`: harga server per baris (urutan sama dengan keranjang) — memuat harga grosir.
 * `thumbs`: info tampilan produk per item_id (warna kategori / foto) untuk thumbnail baris.
 */
export function PosCart({
  quotedLines,
  thumbs,
}: {
  quotedLines?: CheckoutQuote["lines"];
  thumbs?: Map<string, { categoryId: string | null; imageUrl: string | null }>;
}) {
  const items = useCartStore((s) => s.items);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);
  const setServedBy = useCartStore((s) => s.setServedBy);
  const clear = useCartStore((s) => s.clear);
  const orderNotes = useCartStore((s) => s.orderNotes);
  const setOrderNotes = useCartStore((s) => s.setOrderNotes);
  const [confirmingClear, setConfirmingClear] = useState(false);
  // Catatan order dilipat jadi satu tombol sampai dibutuhkan — keranjang tetap ringkas.
  const [notesOpen, setNotesOpen] = useState(false);

  const count = countCartItems(items);
  const showNotes = notesOpen || orderNotes.trim().length > 0;

  // Keranjang juga bisa kosong dari luar (transaksi tersimpan, hold order) —
  // jangan biarkan konfirmasi lama / kolom catatan terbuka saat diisi berikutnya.
  useEffect(() => {
    if (items.length === 0) {
      setConfirmingClear(false);
      setNotesOpen(false);
    }
  }, [items.length]);

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-4">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold">Keranjang</h2>
          {/* Jumlah barang (bukan baris) — sama dengan tombol Bayar di ponsel. */}
          {count > 0 && (
            <span
              aria-label={`${count} barang`}
              className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-primary/10 px-1.5 text-xs font-semibold tabular-nums text-primary"
            >
              {count}
            </span>
          )}
        </div>
        {items.length > 0 &&
          (confirmingClear ? (
            <div
              role="group"
              aria-label="Kosongkan keranjang?"
              className="flex items-center gap-1"
            >
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmingClear(false)}
                className="h-8 rounded-lg px-2.5 text-xs font-medium transition-colors hover:bg-muted"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  clear();
                  setConfirmingClear(false);
                }}
                className="h-8 rounded-lg bg-destructive px-2.5 text-xs font-medium text-destructive-foreground transition-opacity hover:opacity-90"
              >
                Ya, kosongkan
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingClear(true)}
              className="-mr-2 flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Kosongkan
            </button>
          ))}
      </header>

      {items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
            <ShoppingBag className="h-6 w-6 text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold">Keranjang masih kosong</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Ketuk produk atau scan barcode untuk mulai.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2 p-3">
          {items.map((item, index) => (
            <CartItemRow
              key={item.line_key}
              item={item}
              quoted={quotedLines?.[index]}
              thumb={thumbs?.get(item.item_id)}
              onIncrease={() =>
                updateQuantity(item.line_key, item.quantity + 1)
              }
              onDecrease={() =>
                updateQuantity(item.line_key, item.quantity - 1)
              }
              onQuantityChange={(quantity) => updateQuantity(item.line_key, quantity)}
              onRemove={() => removeItem(item.line_key)}
              onStaffChange={(staffId) => setServedBy(item.line_key, staffId)}
            />
          ))}

          {showNotes ? (
            <div className="relative">
              <textarea
                rows={2}
                autoFocus={notesOpen && !orderNotes}
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Catatan order — mis. tanpa es, dibungkus"
                aria-label="Catatan order"
                className="w-full resize-none rounded-xl border border-input bg-card py-2 pl-3 pr-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button
                type="button"
                onClick={() => {
                  setOrderNotes("");
                  setNotesOpen(false);
                }}
                aria-label="Hapus catatan order"
                className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setNotesOpen(true)}
              className="flex h-10 items-center gap-2 rounded-xl border border-dashed border-border px-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
            >
              <NotebookPen className="h-4 w-4" />
              Tambah catatan order
            </button>
          )}
        </div>
      )}
    </div>
  );
}
