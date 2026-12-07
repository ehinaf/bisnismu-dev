"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, ShoppingBag, Store, Truck, UserPlus, UserRound, Wallet } from "lucide-react";
import { CartItemRow } from "@/components/cart-item-row";
import { CategoryChips } from "@/components/pos/category-chips";
import { CustomerPickerModal } from "@/components/pos/customer-picker-modal";
import { DiscountLines } from "@/components/pos/discount-lines";
import { ItemOptionsModal, needsOptions } from "@/components/pos/item-options-modal";
import { MethodTile } from "@/components/pos/payment-panel";
import { ProductGrid } from "@/components/product-grid";
import { ProductViewToggle } from "@/components/pos/product-view-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LeaveGuard } from "@/components/ui/leave-guard";
import { MoneyInput } from "@/components/ui/money-input";
import { SearchInput } from "@/components/ui/search-input";
import { apiClient, ApiError } from "@/lib/api-client";
import { sellableCatalog } from "@/lib/catalog";
import {
  addCartLine,
  countCartItems,
  isCommissionable,
  setCartLineQuantity,
  setCartLineStaff,
  toTransactionLine,
  type CartItem,
} from "@/lib/cart-lines";
import { todayIso } from "@/lib/dates";
import { formatCurrency } from "@/lib/format";
import { useCheckoutQuote } from "@/lib/hooks/use-checkout-quote";
import { addMoney, decimal, subtractMoney } from "@/lib/money";
import { CHANNEL_ICONS } from "@/lib/payment-channels";
import { defaultSchedule, splitSchedule } from "@/lib/preorders";
import { cartSubtotal } from "@/lib/stores/cart-store";
import { toast } from "@/lib/stores/toast-store";
import { cn, newClientRef } from "@/lib/utils";
import type { CatalogItem, Category, Customer, PaymentChannel, PreorderDetail, PreorderType } from "@/lib/types";

const DEPOSIT_PRESETS = [30, 50, 100] as const;

/** Baris pesanan tersimpan → baris keranjang yang bisa diubah. */
function linesFromOrder(order: PreorderDetail, catalog: CatalogItem[]): CartItem[] {
  let lines: CartItem[] = [];
  for (const item of order.items) {
    if (!item.item_id) continue;
    const catalogItem = catalog.find((c) => c.id === item.item_id);
    lines = addCartLine(lines, {
      item_id: item.item_id,
      name: item.item_name_snapshot,
      unit_price: Number(item.unit_price),
      quantity: Number(item.quantity),
      variant_id: item.variant_id,
      variant_name: item.variant_name_snapshot,
      modifier_ids: item.modifiers.flatMap((m) => (m.modifier_id ? [m.modifier_id] : [])),
      modifier_names: item.modifiers.map((m) => m.modifier_name_snapshot),
      open_price: catalogItem?.pricing_type === "open" ? Number(item.unit_price) : null,
      notes: item.notes ?? null,
      unit: catalogItem?.unit ?? null,
    });
  }
  return lines;
}

export function PreorderForm({ outlet, order }: { outlet: { id: string; name: string }; order?: PreorderDetail }) {
  const router = useRouter();
  const editing = !!order;
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [channels, setChannels] = useState<PaymentChannel[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [lines, setLines] = useState<CartItem[]>([]);
  const [customer, setCustomer] = useState<{ id: string; name: string; phone: string | null; address: string | null } | null>(
    order?.customer
      ? { id: order.customer.id, name: order.customer.name, phone: order.customer.phone, address: order.customer.address }
      : null,
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const initialSchedule = order ? splitSchedule(order.scheduled_at) : defaultSchedule();
  const [date, setDate] = useState(initialSchedule.date);
  const [time, setTime] = useState(initialSchedule.time);
  const [orderType, setOrderType] = useState<PreorderType>(order?.order_type ?? "delivery");
  const [address, setAddress] = useState(order?.delivery_address ?? "");
  const [deliveryFee, setDeliveryFee] = useState(order ? Number(order.delivery_fee) : 0);
  const [notes, setNotes] = useState(order?.notes ?? "");
  const [depositChannelId, setDepositChannelId] = useState<string | null>(null);
  const [depositAmount, setDepositAmount] = useState(0);
  const [depositRef, setDepositRef] = useState("");

  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [optionsItem, setOptionsItem] = useState<CatalogItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [dirty, setDirty] = useState(false);
  const clientRef = useRef<string>(newClientRef());

  useEffect(() => {
    Promise.all([
      apiClient.get<CatalogItem[]>("/catalog/items"),
      apiClient.get<Category[]>("/catalog/categories"),
      apiClient.get<PaymentChannel[]>("/tenant/payment-channels"),
    ])
      .then(([items, cats, chans]) => {
        // Bahan baku tidak dijual sebagai menu.
        const menu = sellableCatalog(items, cats);
        setCatalog(menu.items);
        setCategories(menu.categories);
        setChannels(chans.filter((c) => c.is_active));
        if (order) setLines(linesFromOrder(order, items));
      })
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : "Gagal memuat menu."))
      .finally(() => setLoading(false));
    // Sekali saat halaman dibuka.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const touch = () => {
    setDirty(true);
    setError(null);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((i) => {
      if (categoryId && i.category_id !== categoryId) return false;
      return !q || i.name.toLowerCase().includes(q) || (i.sku ?? "").toLowerCase().includes(q);
    });
  }, [catalog, query, categoryId]);
  const categoryNames = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of catalog) if (item.category_id) counts.set(item.category_id, (counts.get(item.category_id) ?? 0) + 1);
    return counts;
  }, [catalog]);
  const thumbs = useMemo(() => new Map(catalog.map((i) => [i.id, { categoryId: i.category_id, imageUrl: i.image_url }])), [catalog]);
  const quantities = useMemo(() => {
    const totals = new Map<string, number>();
    for (const line of lines) totals.set(line.item_id, decimal(totals.get(line.item_id) ?? 0).plus(line.quantity).toNumber());
    return totals;
  }, [lines]);

  const fee = orderType === "delivery" ? deliveryFee : 0;
  const quoteBody = {
    outlet_id: outlet.id,
    items: lines.map(toTransactionLine),
    ...(fee > 0 ? { delivery_fee: fee } : {}),
  };
  const { quote, loading: quoteLoading, error: quoteError } = useCheckoutQuote(
    lines.length > 0 ? "/transactions/quote" : null,
    quoteBody,
  );
  const estimate = quote ? Number(quote.total) : addMoney(cartSubtotal(lines), fee);
  const quotedLines = quote?.lines;

  const scheduledAt = date && time ? new Date(`${date}T${time}`) : null;
  const inPast = !!scheduledAt && scheduledAt.getTime() < Date.now() && !editing;
  const depositChannel = channels.find((c) => c.id === depositChannelId) ?? null;
  const depositTooBig = depositAmount > 0 && !!quote && depositAmount > Number(quote.total);

  const problems = {
    customer: !customer ? "Pilih pelanggan pemesan." : null,
    schedule: !scheduledAt || Number.isNaN(scheduledAt.getTime()) ? "Isi tanggal dan jam." : null,
    address: orderType === "delivery" && !address.trim() ? "Alamat pengantaran wajib diisi." : null,
    items: lines.length === 0 ? "Pilih menu yang dipesan." : null,
    deposit: depositChannel && depositAmount <= 0 ? "Isi nominal DP, atau batalkan pilihan metodenya." : depositTooBig ? "DP melebihi total pesanan." : null,
  };
  const firstProblem = Object.values(problems).find(Boolean) ?? null;

  function handleAdd(item: CatalogItem) {
    if (needsOptions(item)) setOptionsItem(item);
    else {
      touch();
      setLines((l) =>
        addCartLine(l, { item_id: item.id, name: item.name, unit_price: Number(item.base_price), unit: item.unit, commissionable: isCommissionable(item) }),
      );
    }
  }

  function pickCustomer(next: Customer | null) {
    touch();
    if (!next) {
      setCustomer(null);
      return;
    }
    setCustomer({ id: next.id, name: next.name ?? "Tanpa nama", phone: next.phone, address: next.address });
    // Alamat pelanggan jadi titik awal alamat antar bila belum diisi.
    if (!address.trim() && next.address) setAddress(next.address);
  }

  function pickDepositPercent(percent: number) {
    if (!quote) return;
    touch();
    const amount = percent >= 100 ? Number(quote.total) : Math.round((Number(quote.total) * percent) / 100 / 1000) * 1000;
    setDepositAmount(amount);
    if (!depositChannelId) setDepositChannelId(channels.find((c) => c.channel_type === "cash")?.id ?? channels[0]?.id ?? null);
  }

  async function save() {
    setShowErrors(true);
    if (firstProblem || !scheduledAt || !customer) {
      setError(firstProblem);
      return;
    }
    setSaving(true);
    setError(null);
    const body = {
      customer_id: customer.id,
      scheduled_at: scheduledAt.toISOString(),
      order_type: orderType,
      ...(orderType === "delivery" ? { delivery_address: address.trim(), delivery_fee: deliveryFee } : {}),
      notes: notes.trim(),
      items: lines.map(toTransactionLine),
    };
    try {
      const saved = editing
        ? await apiClient.patch<PreorderDetail>(`/preorders/${order.id}`, body)
        : await apiClient.post<PreorderDetail>("/preorders", {
            ...body,
            client_ref: clientRef.current,
            outlet_id: outlet.id,
            ...(depositChannel && depositAmount > 0
              ? {
                  deposit: {
                    payment_channel_id: depositChannel.id,
                    amount: depositAmount,
                    ...(depositRef.trim() ? { reference_number: depositRef.trim() } : {}),
                  },
                }
              : {}),
          });
      setDirty(false);
      toast.success(editing ? "Pesanan diperbarui." : `Pesanan ${saved.transaction_number} dicatat.`);
      router.replace(`/preorders/${saved.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan pesanan.");
      // Isi berubah setelah gagal = percobaan baru, bukan retry.
      clientRef.current = newClientRef();
    } finally {
      setSaving(false);
    }
  }

  const fieldError = (key: keyof typeof problems) =>
    showErrors && problems[key] ? <p className="text-xs text-destructive">{problems[key]}</p> : null;

  if (loadError) {
    return <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{loadError}</p>;
  }

  return (
    <>
      <LeaveGuard when={dirty && !saving} title="Tinggalkan pesanan?" description="Isian pesanan yang belum disimpan akan hilang." />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_26rem] xl:grid-cols-[minmax(0,1fr)_30rem]">
        {/* Menu */}
        <section aria-label="Pilih menu" className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-4">
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold">Menu</h2>
              <span className="text-xs text-muted-foreground">Ketuk untuk menambah ke pesanan</span>
            </div>
            <div className="flex gap-2">
              <SearchInput value={query} onChange={setQuery} label="Cari menu" placeholder="Cari menu…" className="min-w-0 flex-1" />
              <ProductViewToggle size="sm" />
            </div>
            {categories.length > 0 && (
              <CategoryChips
                categories={categories}
                activeCategoryId={categoryId}
                onSelect={setCategoryId}
                counts={categoryCounts}
                totalCount={catalog.length}
              />
            )}
          </div>
          <ProductGrid
            items={filtered}
            loading={loading}
            onAdd={handleAdd}
            cartQuantities={quantities}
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
        </section>

        {/* Rincian pesanan */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-4">
          <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-col gap-1.5">
              <Label>Pemesan</Label>
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  customer ? "border-border" : "border-dashed border-border text-muted-foreground",
                  showErrors && problems.customer && "border-destructive",
                )}
              >
                {customer ? <UserRound aria-hidden className="h-4 w-4 text-primary" /> : <UserPlus aria-hidden className="h-4 w-4" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-foreground">{customer ? customer.name : "Pilih atau tambah pelanggan"}</span>
                  {customer?.phone && <span className="block text-xs text-muted-foreground">{customer.phone}</span>}
                </span>
                <span className="text-xs font-semibold text-primary">{customer ? "Ganti" : "Wajib"}</span>
              </button>
              {fieldError("customer")}
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="preorder-date">Tanggal antar / ambil</Label>
                <Input
                  id="preorder-date"
                  type="date"
                  value={date}
                  min={editing ? undefined : todayIso()}
                  onChange={(e) => {
                    touch();
                    setDate(e.target.value);
                  }}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="preorder-time">Jam</Label>
                <Input
                  id="preorder-time"
                  type="time"
                  value={time}
                  onChange={(e) => {
                    touch();
                    setTime(e.target.value);
                  }}
                />
              </div>
            </div>
            {fieldError("schedule")}
            {inPast && <p className="text-xs text-warning">Jadwal ini sudah lewat — pastikan tanggalnya benar.</p>}

            <div role="radiogroup" aria-label="Cara penyerahan" className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: "delivery", label: "Diantar", icon: Truck },
                  { value: "takeaway", label: "Diambil sendiri", icon: Store },
                ] as const
              ).map((option) => {
                const selected = orderType === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      touch();
                      setOrderType(option.value);
                    }}
                    className={cn(
                      "flex h-11 items-center justify-center gap-2 rounded-xl border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected ? "border-primary bg-primary/5 text-primary ring-1 ring-primary" : "border-border text-muted-foreground hover:border-primary/40",
                    )}
                  >
                    <option.icon aria-hidden className="h-4 w-4" />
                    {option.label}
                  </button>
                );
              })}
            </div>
            {orderType === "delivery" && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="preorder-address">Alamat pengantaran</Label>
                  <textarea
                    id="preorder-address"
                    rows={2}
                    maxLength={1000}
                    value={address}
                    onChange={(e) => {
                      touch();
                      setAddress(e.target.value);
                    }}
                    placeholder="Jalan, nomor, patokan, nama penerima"
                    className={cn(
                      "w-full resize-none rounded-lg border border-input bg-card px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring",
                      showErrors && problems.address && "border-destructive",
                    )}
                  />
                  {fieldError("address")}
                </div>
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="preorder-fee">Ongkos kirim</Label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">Rp</span>
                    <MoneyInput
                      id="preorder-fee"
                      value={deliveryFee}
                      onValueChange={(v) => {
                        touch();
                        setDeliveryFee(v);
                      }}
                      className="h-10 w-36 pl-9 text-right tabular-nums"
                      placeholder="0"
                    />
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold">Isi pesanan</h2>
              {lines.length > 0 && <span className="text-xs text-muted-foreground">{countCartItems(lines)} porsi/barang</span>}
            </div>
            {lines.length === 0 ? (
              <div
                className={cn(
                  "flex flex-col items-center gap-2 rounded-xl border border-dashed py-6 text-center text-sm text-muted-foreground",
                  showErrors && problems.items ? "border-destructive" : "border-border",
                )}
              >
                <ShoppingBag aria-hidden className="h-7 w-7 text-muted-foreground/50" />
                Pilih menu dari daftar.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {lines.map((line, index) => (
                  <CartItemRow
                    key={line.line_key}
                    item={line}
                    quoted={quotedLines?.[index]}
                    thumb={thumbs.get(line.item_id)}
                    onIncrease={() => {
                      touch();
                      setLines((l) => setCartLineQuantity(l, line.line_key, line.quantity + 1));
                    }}
                    onDecrease={() => {
                      touch();
                      setLines((l) => setCartLineQuantity(l, line.line_key, line.quantity - 1));
                    }}
                    onQuantityChange={(q) => {
                      touch();
                      setLines((l) => setCartLineQuantity(l, line.line_key, q));
                    }}
                    onRemove={() => {
                      touch();
                      setLines((l) => setCartLineQuantity(l, line.line_key, 0));
                    }}
                    onStaffChange={(staffId) => setLines((l) => setCartLineStaff(l, line.line_key, staffId))}
                  />
                ))}
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="preorder-notes">Catatan pesanan</Label>
              <textarea
                id="preorder-notes"
                rows={2}
                maxLength={1000}
                value={notes}
                onChange={(e) => {
                  touch();
                  setNotes(e.target.value);
                }}
                placeholder="Mis. acara syukuran 100 orang, sambal dipisah, kotak warna hijau"
                className="w-full resize-none rounded-lg border border-input bg-card px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            {lines.length > 0 && (
              <dl className="flex flex-col gap-1.5 border-t border-border pt-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="tabular-nums">{formatCurrency(quote ? quote.subtotal : cartSubtotal(lines))}</dd>
                </div>
                {quote && <DiscountLines quote={quote} />}
                {quote && addMoney(quote.tax_total, quote.service_charge_total) > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Pajak &amp; biaya</dt>
                    <dd className="tabular-nums">{formatCurrency(addMoney(quote.tax_total, quote.service_charge_total))}</dd>
                  </div>
                )}
                {fee > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Ongkos kirim</dt>
                    <dd className="tabular-nums">{formatCurrency(fee)}</dd>
                  </div>
                )}
                <div className="mt-1 flex items-baseline justify-between border-t border-border pt-2">
                  <dt className="font-semibold">Total pesanan</dt>
                  <dd className="text-lg font-bold tabular-nums">{quoteLoading ? "…" : formatCurrency(estimate)}</dd>
                </div>
                {quoteError && <p className="text-xs text-destructive">{quoteError}</p>}
                <p className="text-xs text-muted-foreground">
                  Harga dikunci sekarang; diskon otomatis dihitung ulang saat pelunasan.
                </p>
              </dl>
            )}
          </section>

          {!editing && channels.length > 0 && (
            <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4" aria-labelledby="preorder-dp">
              <div className="flex items-baseline justify-between">
                <h2 id="preorder-dp" className="text-sm font-semibold">
                  DP / uang muka <span className="font-normal text-muted-foreground">(opsional)</span>
                </h2>
                {depositChannel && (
                  <button
                    type="button"
                    onClick={() => {
                      setDepositChannelId(null);
                      setDepositAmount(0);
                    }}
                    className="text-xs font-medium text-muted-foreground hover:text-destructive"
                  >
                    Tanpa DP
                  </button>
                )}
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(6.25rem,1fr))] gap-2">
                {channels.map((c) => (
                  <MethodTile
                    key={c.id}
                    icon={CHANNEL_ICONS[c.channel_type] ?? Wallet}
                    label={c.name}
                    selected={c.id === depositChannelId}
                    onClick={() => {
                      touch();
                      setDepositChannelId(c.id);
                    }}
                  />
                ))}
              </div>
              {quote && (
                <div className="flex flex-wrap gap-1.5">
                  {DEPOSIT_PRESETS.map((percent) => (
                    <button
                      key={percent}
                      type="button"
                      onClick={() => pickDepositPercent(percent)}
                      className="h-8 rounded-full border border-border px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                    >
                      {percent >= 100 ? "Lunas di muka" : `${percent}% · ${formatCurrency(Math.round((Number(quote.total) * percent) / 100 / 1000) * 1000)}`}
                    </button>
                  ))}
                </div>
              )}
              {depositChannel && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="preorder-dp-amount">Nominal DP</Label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">Rp</span>
                      <MoneyInput
                        id="preorder-dp-amount"
                        autoFocus
                        value={depositAmount}
                        onValueChange={(v) => {
                          touch();
                          setDepositAmount(v);
                        }}
                        className="h-11 w-40 pl-9 text-right text-base font-semibold tabular-nums"
                        placeholder="0"
                      />
                    </div>
                  </div>
                  {depositChannel.channel_type !== "cash" && (
                    <Input
                      aria-label="Nomor referensi DP"
                      value={depositRef}
                      maxLength={100}
                      onChange={(e) => setDepositRef(e.target.value)}
                      placeholder="No. referensi / bukti transfer (opsional)"
                    />
                  )}
                  {depositChannel.channel_type === "cash" && (
                    <p className="text-xs text-muted-foreground">DP tunai masuk ke laci shift yang sedang buka.</p>
                  )}
                  {quote && depositAmount > 0 && !depositTooBig && (
                    <p className="text-xs text-muted-foreground">
                      Sisa dibayar saat pesanan selesai: {formatCurrency(subtractMoney(quote.total, depositAmount))}
                    </p>
                  )}
                  {fieldError("deposit")}
                </div>
              )}
            </section>
          )}

          <div className="flex flex-col gap-2">
            {error && (
              <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
            <Button size="lg" className="h-12 rounded-xl" disabled={saving || loading} onClick={() => void save()}>
              <CalendarClock className="h-5 w-5" />
              {saving ? "Menyimpan…" : editing ? "Simpan perubahan" : depositAmount > 0 && depositChannel ? "Simpan pesanan & terima DP" : "Simpan pesanan"}
            </Button>
            {editing && Number(order.deposit_total) > 0 && (
              <p className="text-center text-xs text-muted-foreground">
                DP {formatCurrency(order.deposit_total)} tetap tercatat. Harga dihitung ulang dengan harga menu saat ini.
              </p>
            )}
          </div>
        </aside>
      </div>

      <CustomerPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        selection={{
          selected: customer ? { id: customer.id, name: customer.name } : null,
          onSelect: pickCustomer,
          createHint: "Langsung dipilih sebagai pemesan.",
          clearLabel: "Lepas pemesan",
        }}
      />
      <ItemOptionsModal
        item={optionsItem}
        onClose={() => setOptionsItem(null)}
        onAdd={(line) => {
          touch();
          setLines((l) => addCartLine(l, line));
          setOptionsItem(null);
        }}
      />
    </>
  );
}
