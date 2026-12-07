import { useRef, useState, type CSSProperties } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { ServedBySelect } from "@/components/pos/served-by-select";
import { categoryHue, productInitials } from "@/lib/category-colors";
import { formatCurrency } from "@/lib/format";
import type { CartItem } from "@/lib/stores/cart-store";
import { lineSubtotal } from "@/lib/pos-pricing";
import { formatQuantity, parseWeighedQuantity, quantityToInput } from "@/lib/stock";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import { assetUrl } from "@/lib/api-client";

// Baris keranjang ala "nota aktif": thumbnail (foto / warna kategori + inisial,
// sama dengan kartu produk), nama & pilihan, stepper ringkas; kanan = total
// baris + harga satuan. Saat jumlah 1, tombol "−" menjadi tombol hapus.
export function CartItemRow({
  item,
  quoted,
  thumb,
  onIncrease,
  onDecrease,
  onQuantityChange,
  onRemove,
  onStaffChange,
}: {
  item: CartItem;
  /** Harga dari server; sebelum datang, dipakai pratinjau lokal. */
  quoted?: { unit_price: string; subtotal: string };
  /** Info tampilan produk dari katalog (opsional). */
  thumb?: { categoryId: string | null; imageUrl: string | null };
  onIncrease: () => void;
  onDecrease: () => void;
  /** Ketik jumlah langsung — hanya untuk satuan desimal (kg, liter). */
  onQuantityChange: (quantity: number) => void;
  onRemove: () => void;
  onStaffChange: (staffId: string | null) => void;
}) {
  const unitPrice = quoted ? Number(quoted.unit_price) : item.unit_price;
  const lineTotal = quoted ? Number(quoted.subtotal) : lineSubtotal(item.unit_price, item.quantity);
  const hue = categoryHue(thumb?.categoryId ?? null);
  const single = item.quantity <= 1;

  return (
    <div className="flex gap-3 rounded-xl bg-muted/50 p-2.5">
      <span
        aria-hidden
        style={hue ? ({ "--cat": hue } as CSSProperties) : undefined}
        className={cn(
          // Tablet (kolom keranjang sempit): tanpa thumbnail supaya nama barang terbaca utuh.
          "relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg text-xs font-semibold md:max-xl:hidden",
          hue
            ? "bg-[hsl(var(--cat)_55%/0.16)] text-[hsl(var(--cat)_30%)] dark:bg-[hsl(var(--cat)_55%/0.22)] dark:text-[hsl(var(--cat)_78%)]"
            : "bg-card text-muted-foreground",
        )}
      >
        {thumb?.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={assetUrl(thumb.imageUrl)!} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          productInitials(item.name)
        )}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-5">{item.name}</p>
            {item.options_label && <p className="truncate text-xs text-primary">{item.options_label}</p>}
          </div>
          <span className="shrink-0 text-sm font-semibold leading-5 tabular-nums">{formatCurrency(lineTotal)}</span>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-2">
          {/* Stepper */}
          <div className="inline-flex items-center gap-0.5 rounded-full border border-border bg-card p-0.5">
            <button
              type="button"
              onClick={single ? onRemove : onDecrease}
              aria-label={single ? `Hapus ${item.name}` : "Kurangi"}
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors",
                single ? "hover:bg-destructive/10 hover:text-destructive" : "hover:bg-muted hover:text-foreground",
              )}
            >
              {single ? <Trash2 className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
            </button>
            {item.unit?.allow_decimal ? (
              <QuantityInput
                label={`Jumlah ${item.name} (${item.unit.symbol})`}
                value={item.quantity}
                onCommit={onQuantityChange}
              />
            ) : (
              <span className="min-w-[1.75rem] text-center text-sm font-semibold tabular-nums">{formatQuantity(item.quantity)}</span>
            )}
            <button
              type="button"
              onClick={onIncrease}
              aria-label="Tambah"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="truncate text-xs text-muted-foreground tabular-nums">
            {unitPrice !== item.unit_price && <s className="mr-1">{formatCurrency(item.unit_price)}</s>}
            {formatCurrency(unitPrice)} / {item.unit?.symbol ?? "item"}
          </p>
        </div>

        {item.commissionable && <ServedBySelect itemName={item.name} value={item.served_by} onChange={onStaffChange} />}
      </div>
    </div>
  );
}

// Disimpan saat fokus pindah atau Enter; Escape membatalkan ketikan.
function QuantityInput({ label, value, onCommit }: { label: string; value: number; onCommit: (quantity: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);

  function commit() {
    if (draft === null) return;
    setDraft(null);
    if (cancelled.current) return;
    const next = parseWeighedQuantity(draft);
    if (next > 0) onCommit(next);
    else toast.error("Jumlah tidak valid. Contoh: 3,5");
  }

  return (
    <input
      aria-label={label}
      inputMode="decimal"
      autoComplete="off"
      // Tanpa titik ribuan: di kolom ini titik berarti desimal.
      value={draft ?? quantityToInput(value)}
      onFocus={(e) => {
        cancelled.current = false;
        setDraft(quantityToInput(value));
        const input = e.currentTarget;
        requestAnimationFrame(() => input.select());
      }}
      onChange={(e) => setDraft(e.target.value.replace(/[^\d.,]/g, ""))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          // Jangan sampai ikut menutup modal yang membungkus keranjang.
          e.stopPropagation();
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
      // Berbingkai supaya terlihat bisa diketuk (beda dari angka satuan bulat).
      className="h-7 w-14 rounded-md border border-input bg-muted/50 text-center text-sm font-semibold tabular-nums outline-none focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-ring"
    />
  );
}
