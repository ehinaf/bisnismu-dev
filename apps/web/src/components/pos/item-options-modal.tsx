"use client";

import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { useEffect, useState } from "react";
import {
  Check,
  Info,
  Minus,
  NotebookPen,
  Plus,
  ShoppingCart,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { cn } from "@/lib/utils";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { isCommissionable, type NewCartLine } from "@/lib/cart-lines";
import type { CatalogItem, PosItemOptions } from "@/lib/types";
import { addMoney, decimal } from "@/lib/money";
import { lineSubtotal } from "@/lib/pos-pricing";
import { parseQuantity, parseWeighedQuantity, quantityToInput } from "@/lib/stock";
import { Tooltip } from "@/components/ui/tooltip";

/** Item yang dibuka dulu: ada pilihan (varian, modifier, harga manual) atau jumlahnya harus diisi (kg). */
export function needsOptions(item: CatalogItem): boolean {
  return (
    item.variant_count > 0 ||
    item.modifier_group_count > 0 ||
    item.pricing_type === "open" ||
    !!item.unit?.allow_decimal
  );
}

type Group = PosItemOptions["modifier_groups"][number];

function minRequired(group: Group): number {
  return Math.max(group.min_select, group.is_required ? 1 : 0);
}

/** Jumlah pesanan: satuan non-desimal hanya bilangan bulat; null bila tidak valid atau 0. */
function readQuantity(text: string, allowDecimal: boolean): number | null {
  const value = allowDecimal ? parseWeighedQuantity(text) : parseQuantity(text);
  if (!(value > 0) || (!allowDecimal && !Number.isInteger(value))) return null;
  return value;
}

/** 3.5 → "3,5" (format Indonesia, tanpa nol berlebih). */
function formatQty(value: number): string {
  return value.toLocaleString("id-ID", { maximumFractionDigits: 3 });
}

// Pemilih varian / modifier / harga bebas sebelum item masuk keranjang. Aturan
// sama dengan validasi server (resolveLineModifiers); harga di sini pratinjau.
export function ItemOptionsModal({
  item,
  initialVariantId,
  onClose,
  onAdd,
}: {
  item: CatalogItem | null;
  /** Varian yang sudah diketahui, mis. dari scan barcode varian. */
  initialVariantId?: string | null;
  onClose: () => void;
  onAdd: (line: NewCartLine) => void;
}) {
  const [options, setOptions] = useState<PosItemOptions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [openPrice, setOpenPrice] = useState(0);
  // Teks jumlah apa adanya (boleh "3,5" saat satuan desimal seperti kg).
  const [quantityText, setQuantityText] = useState("1");
  const [notes, setNotes] = useState("");
  // Ditandai setelah kasir menekan Tambah dengan pilihan wajib yang kurang.
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (!item) return;
    setOptions(null);
    setError(null);
    setVariantId(null);
    setSelected({});
    setOpenPrice(0);
    setQuantityText("1");
    setNotes("");
    setShowErrors(false);
    apiClient
      .get<PosItemOptions>(`/catalog/items/${item.id}/pos-options`)
      .then((o) => {
        setOptions(o);
        if (o.variants.length === 1) setVariantId(o.variants[0].id);
        else if (o.variants.some((v) => v.id === initialVariantId)) setVariantId(initialVariantId!);
      })
      .catch((err) =>
        setError(
          err instanceof ApiError ? err.message : "Gagal memuat pilihan item.",
        ),
      );
  }, [item, initialVariantId]);

  if (!item) return null;

  const isOpen = options?.pricing_type === "open";
  const variant = options?.variants.find((v) => v.id === variantId) ?? null;
  const chosenModifiers =
    options?.modifier_groups.flatMap((g) =>
      g.modifiers.filter((m) => (selected[g.id] ?? []).includes(m.id)),
    ) ?? [];
  const unitPrice = addMoney(
    isOpen ? openPrice : (options?.base_price ?? 0),
    variant?.price_adjustment ?? 0,
    ...chosenModifiers.map((m) => m.price_adjustment),
  );

  const unit = options?.unit ?? null;
  const decimalQty = !!unit?.allow_decimal;
  const qtyStep = decimalQty ? 0.5 : 1;
  const quantity = readQuantity(quantityText, decimalQty);
  const qtyValid = quantity !== null;
  const qty = quantity ?? 0;
  const perUnit = unit ? `/ ${unit.symbol}` : "";

  function stepQuantity(direction: 1 | -1) {
    const next = decimal(qty)
      .plus(direction * qtyStep)
      .toNumber();
    if (next <= 0) return;
    setQuantityText(quantityToInput(next));
  }

  const groupInvalid = (g: Group) => {
    const count = (selected[g.id] ?? []).length;
    return count < minRequired(g) || count > g.max_select;
  };
  const valid =
    !!options &&
    (options.variants.length === 0 || !!variantId) &&
    !options.modifier_groups.some(groupInvalid) &&
    (!isOpen || openPrice > 0) &&
    qtyValid;

  function toggleModifier(group: Group, modifierId: string) {
    setSelected((prev) => {
      const current = prev[group.id] ?? [];
      if (group.selection_type === "single" || group.max_select === 1) {
        return {
          ...prev,
          [group.id]:
            current.includes(modifierId) && !group.is_required
              ? []
              : [modifierId],
        };
      }
      if (current.includes(modifierId))
        return {
          ...prev,
          [group.id]: current.filter((id) => id !== modifierId),
        };
      if (current.length >= group.max_select) return prev;
      return { ...prev, [group.id]: [...current, modifierId] };
    });
  }

  function handleAdd() {
    if (!options || !valid) return;
    onAdd({
      item_id: options.id,
      name: options.name,
      unit: options.unit,
      unit_price: unitPrice,
      quantity: qty,
      variant_id: variant?.id ?? null,
      variant_name: variant?.name ?? null,
      modifier_ids: chosenModifiers.map((m) => m.id),
      modifier_names: chosenModifiers.map((m) => m.name),
      open_price: isOpen ? openPrice : null,
      notes,
      commissionable: !!item && isCommissionable(item),
    });
  }

  const adjustment = (value: string) =>
    Number(value) !== 0
      ? `${Number(value) > 0 ? "+" : "−"}${formatCurrency(Math.abs(Number(value)))}`
      : "";
  const summary = [variant?.name, ...chosenModifiers.map((m) => m.name)]
    .filter(Boolean)
    .join(" · ");
  const firstInvalid = !options
    ? null
    : options.variants.length > 0 && !variantId
      ? "variant"
      : (options.modifier_groups.find(groupInvalid)?.id ??
        (isOpen && openPrice <= 0
          ? "open-price"
          : !qtyValid
            ? "quantity"
            : null));

  // Belum lengkap → jangan cuma tombol mati: tunjukkan bagian yang kurang.
  function handleSubmit() {
    if (valid) {
      handleAdd();
      return;
    }
    setShowErrors(true);
    if (firstInvalid)
      document
        .getElementById(`opt-section-${firstInvalid}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={item.name}
      description={
        item.pricing_type === "open"
          ? "Harga ditentukan saat transaksi"
          : `${formatCurrency(options?.base_price ?? item.base_price)}${perUnit ? ` ${perUnit}` : ""}${
              options &&
              (options.variants.length > 0 ||
                options.modifier_groups.length > 0)
                ? " · harga dasar"
                : ""
            }`
      }
      className="sm:max-w-lg"
      bodyClassName="p-0"
    >
      {error ? (
        <p
          role="alert"
          className="m-5 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : !options ? (
        <SkeletonRegion
          label="Memuat pilihan item"
          className="flex flex-col gap-5 p-5"
        >
          {[3, 4].map((rows, g) => (
            <div key={g} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-28" />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {Array.from({ length: rows }).map((_, i) => (
                  <Skeleton key={i} className="h-12 rounded-xl" />
                ))}
              </div>
            </div>
          ))}
        </SkeletonRegion>
      ) : (
        <div className="flex flex-col">
          <div className="flex flex-col gap-5 p-5">
            {options.description && (
              <p className="flex items-start gap-2 rounded-xl bg-muted/60 px-3 py-2.5 text-sm text-muted-foreground">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                {options.description}
              </p>
            )}

            {isOpen && (
              <section
                id="opt-section-open-price"
                className="flex flex-col gap-2"
              >
                <SectionHeader
                  title="Harga"
                  required
                  done={openPrice > 0}
                  error={showErrors && openPrice <= 0}
                  rule="Isi nominal"
                  htmlFor="open-price"
                />
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                    Rp
                  </span>
                  <MoneyInput
                    id="open-price"
                    value={openPrice}
                    onValueChange={setOpenPrice}
                    placeholder="0"
                    autoFocus
                    className={cn(
                      "h-12 rounded-xl pl-11 text-lg font-semibold tabular-nums",
                      showErrors && openPrice <= 0 && "border-destructive",
                    )}
                  />
                </div>
              </section>
            )}

            {options.variants.length > 0 && (
              <fieldset
                id="opt-section-variant"
                className="flex flex-col gap-2"
              >
                <SectionHeader
                  as="legend"
                  title="Varian"
                  required
                  done={!!variantId}
                  error={showErrors && !variantId}
                  rule="Pilih 1"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {options.variants.map((v) => (
                    <OptionRow
                      key={v.id}
                      kind="radio"
                      selected={variantId === v.id}
                      label={v.name}
                      price={adjustment(v.price_adjustment)}
                      onClick={() => setVariantId(v.id)}
                    />
                  ))}
                </div>
              </fieldset>
            )}

            {options.modifier_groups.map((group) => {
              const min = minRequired(group);
              const single =
                group.selection_type === "single" || group.max_select === 1;
              const picked = selected[group.id] ?? [];
              const full = !single && picked.length >= group.max_select;
              const rule = single
                ? "Pilih 1"
                : min > 0
                  ? `Pilih ${min === group.max_select ? min : `${min}–${group.max_select}`}`
                  : `Maks. ${group.max_select}`;
              return (
                <fieldset
                  key={group.id}
                  id={`opt-section-${group.id}`}
                  className="flex flex-col gap-2"
                >
                  <SectionHeader
                    as="legend"
                    title={group.name}
                    required={min > 0}
                    done={min > 0 && !groupInvalid(group)}
                    error={showErrors && groupInvalid(group)}
                    rule={
                      !single && picked.length > 0
                        ? `${rule} · ${picked.length} dipilih`
                        : rule
                    }
                  />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {group.modifiers.map((m) => {
                      const isSel = picked.includes(m.id);
                      return (
                        <OptionRow
                          key={m.id}
                          kind={single ? "radio" : "checkbox"}
                          selected={isSel}
                          dimmed={full && !isSel}
                          label={m.name}
                          price={adjustment(m.price_adjustment)}
                          onClick={() => toggleModifier(group, m.id)}
                        />
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}

            <section className="flex flex-col gap-2">
              <SectionHeader
                title="Catatan"
                rule="Opsional"
                htmlFor="item-notes"
              />
              <div className="relative">
                <NotebookPen className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="item-notes"
                  value={notes}
                  maxLength={100}
                  onChange={(e) => setNotes(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleSubmit();
                    }
                  }}
                  placeholder="Mis. tanpa bawang, sambal dipisah"
                  className="h-11 w-full rounded-xl border border-input bg-card pl-10 pr-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            </section>
          </div>

          {/* Footer menempel: ringkasan pilihan, jumlah, tombol tambah */}
          <div className="sticky bottom-0 flex flex-col gap-3 border-t border-border bg-card px-5 py-4">
            {(summary || (qtyValid && qty !== 1) || unit) && (
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <p className="min-w-0 truncate">
                  {summary ? (
                    <>
                      <span className="font-medium text-foreground">
                        Dipilih:
                      </span>{" "}
                      {summary}
                    </>
                  ) : null}
                </p>
                {qtyValid && (
                  <p className="shrink-0 tabular-nums">
                    {formatQty(qty)}
                    {unit ? ` ${unit.symbol}` : ""} ×{" "}
                    {formatCurrency(unitPrice)}
                  </p>
                )}
              </div>
            )}
            {/* Di HP yang sempit tombol Tambah turun ke baris sendiri, tidak terpotong. */}
            <div className="flex flex-wrap items-center gap-3">
              <div
                id="opt-section-quantity"
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border bg-card p-1",
                  showErrors && !qtyValid
                    ? "border-destructive"
                    : "border-border",
                )}
              >
                <button
                  type="button"
                  aria-label="Kurangi jumlah"
                  disabled={!qtyValid || qty - qtyStep <= 0}
                  onClick={() => stepQuantity(-1)}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  <Minus className="h-4 w-4" />
                </button>
                {/* Bisa diketik langsung — mis. berat timbangan "3,5" kg. */}
                <label className="flex items-baseline gap-1 px-0.5">
                  <span className="sr-only">
                    Jumlah{unit ? ` (${unit.symbol})` : ""}
                  </span>
                  <input
                    // Barang timbangan: langsung ketik beratnya lalu Enter.
                    autoFocus={decimalQty && !isOpen}
                    value={quantityText}
                    onChange={(e) =>
                      setQuantityText(e.target.value.replace(/[^\d.,]/g, ""))
                    }
                    onFocus={(e) => e.currentTarget.select()}
                    onBlur={() =>
                      quantity !== null && setQuantityText(quantityToInput(quantity))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "ArrowUp") {
                        e.preventDefault();
                        stepQuantity(1);
                      } else if (e.key === "ArrowDown") {
                        e.preventDefault();
                        stepQuantity(-1);
                      } else if (e.key === "Enter") {
                        e.preventDefault();
                        handleSubmit();
                      }
                    }}
                    inputMode={decimalQty ? "decimal" : "numeric"}
                    aria-invalid={!qtyValid}
                    className={cn(
                      "h-9 bg-transparent text-center text-base font-semibold tabular-nums outline-none",
                      decimalQty ? "w-16" : "w-9",
                      !qtyValid && "text-destructive",
                    )}
                  />
                  {unit && (
                    <span className="text-xs font-medium text-muted-foreground">
                      {unit.symbol}
                    </span>
                  )}
                </label>
                <button
                  type="button"
                  aria-label="Tambah jumlah"
                  onClick={() => stepQuantity(1)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={handleSubmit}
                className={cn(
                  "flex h-12 min-w-[12rem] flex-1 items-center justify-between gap-3 rounded-xl px-4 text-sm font-semibold transition-opacity",
                  valid
                    ? "bg-primary text-primary-foreground shadow-sm hover:opacity-90"
                    : "bg-primary/50 text-primary-foreground",
                )}
              >
                <span className="flex min-w-0 items-center gap-2 truncate">
                  <ShoppingCart className="h-4 w-4 shrink-0" />
                  {valid
                    ? "Tambah ke keranjang"
                    : !qtyValid && options.variants.length === 0
                      ? "Isi jumlah"
                      : "Lengkapi pilihan"}
                </span>
                <span className="shrink-0 text-base tabular-nums">
                  {formatCurrency(lineSubtotal(unitPrice, qty))}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

// Judul bagian: nama + lencana Wajib/Opsional (hijau ✓ bila sudah lengkap,
// merah bila ditandai kurang) + aturan pilih.
export function SectionHeader({
  title,
  rule,
  required = false,
  done = false,
  error = false,
  as = "div",
  htmlFor,
}: {
  title: string;
  rule: string;
  required?: boolean;
  done?: boolean;
  error?: boolean;
  as?: "div" | "legend";
  htmlFor?: string;
}) {
  const Tag = as;
  return (
    <Tag className="mb-0.5 flex w-full items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-2">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="truncate text-sm font-semibold">
            {title}
          </label>
        ) : (
          <span className="truncate text-sm font-semibold">{title}</span>
        )}
        {required &&
          (done ? (
            <span className="flex items-center gap-0.5 rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
              <Check className="h-3 w-3" strokeWidth={3} />
              Lengkap
            </span>
          ) : (
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                error
                  ? "bg-destructive text-destructive-foreground"
                  : "bg-destructive/10 text-destructive",
              )}
            >
              Wajib
            </span>
          ))}
      </span>
      <span
        className={cn(
          "shrink-0 text-xs",
          error ? "font-medium text-destructive" : "text-muted-foreground",
        )}
      >
        {error ? "Belum dipilih" : rule}
      </span>
    </Tag>
  );
}

// Baris opsi: indikator radio (pilih satu) / kotak centang (boleh beberapa),
// nama, dan selisih harga di kanan.
export function OptionRow({
  kind,
  selected,
  dimmed = false,
  label,
  price,
  onClick,
}: {
  kind: "radio" | "checkbox";
  selected: boolean;
  dimmed?: boolean;
  label: string;
  price: string;
  onClick: () => void;
}) {
  return (
    <Tooltip content={label.length > 22 ? label : null} className="flex">
      <button
        type="button"
        role={kind}
        aria-checked={selected}
        onClick={onClick}
        className={cn(
          "flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          selected
            ? "border-primary bg-primary/5 ring-1 ring-primary"
            : "border-border bg-card hover:border-primary/40 hover:bg-muted/50",
          dimmed && "opacity-50",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "flex h-5 w-5 shrink-0 items-center justify-center border-2 transition-colors",
            kind === "radio" ? "rounded-full" : "rounded-md",
            selected
              ? "border-primary bg-primary text-primary-foreground"
              : "border-muted-foreground/40 bg-card",
          )}
        >
          {selected &&
            (kind === "radio" ? (
              <span className="h-2 w-2 rounded-full bg-primary-foreground" />
            ) : (
              <Check className="h-3 w-3" strokeWidth={3} />
            ))}
        </span>
        <span
          className={cn(
            "line-clamp-2 min-w-0 flex-1 font-medium leading-snug",
            selected && "text-primary",
          )}
        >
          {label}
        </span>
        {price && (
          <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
            {price}
          </span>
        )}
      </button>
    </Tooltip>
  );
}
