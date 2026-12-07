"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, PauseCircle, ShoppingCart, Wallet } from "lucide-react";
import { ProductGrid } from "@/components/product-grid";
import { Modal } from "@/components/ui/modal";
import { Kbd } from "@/components/ui/kbd";
import { PosOrderButtons, PosSearch } from "@/components/pos/pos-toolbar";
import { CategoryChips } from "@/components/pos/category-chips";
import { ProductViewToggle } from "@/components/pos/product-view-toggle";
import { useProductView } from "@/lib/hooks/use-product-view";
import { sellableCatalog } from "@/lib/catalog";
import { OpenShiftDialog } from "@/components/shell/shift-dialogs";
import { PosCart } from "@/components/pos/pos-cart";
import { PaymentPanel } from "@/components/pos/payment-panel";
import { CheckoutProgress, type CheckoutState } from "@/components/pos/checkout-progress";
import { PosActionBar } from "@/components/pos/pos-action-bar";
import { CustomerPickerModal, type CustomerPickerMode } from "@/components/pos/customer-picker-modal";
import { CustomerCard } from "@/components/pos/customer-card";
import { TablePickerModal } from "@/components/pos/table-picker-modal";
import { VoucherModal } from "@/components/pos/voucher-modal";
import { ItemOptionsModal, needsOptions } from "@/components/pos/item-options-modal";
import { apiClient, ApiError, isConnectionError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { usePosHotkeys } from "@/lib/hooks/use-pos-hotkeys";
import { useCheckoutQuote } from "@/lib/hooks/use-checkout-quote";
import { useCashdrawer } from "@/lib/hooks/use-cashdrawer";
import { useOpenOrdersCount } from "@/lib/hooks/use-open-orders-count";
import { useOutletStore } from "@/lib/stores/outlet-store";
import { voucherState } from "@/lib/promotions";
import { cartSubtotal, useCartStore } from "@/lib/stores/cart-store";
import { countCartItems, isCommissionable, toTransactionLine } from "@/lib/cart-lines";
import { toast } from "@/lib/stores/toast-store";
import type { BusinessSettings, CatalogItem, Category, InventoryRow, PaymentChannel, Tax } from "@/lib/types";
import { addMoney, decimal } from "@/lib/money";
import { stockTotals, tileStock } from "@/lib/pos-stock";

const PAGE_SIZE = 24;

interface CreateTransactionResponse {
  transaction: { id: string; total: string; change_due: string };
  receipt_url: string;
}

export default function TransactionsPage() {
  const router = useRouter();
  const activeOutletId = useOutletStore((s) => s.activeOutletId);
  const { session: drawerSession } = useCashdrawer();
  const { count: openOrdersCount, refresh: refreshOpenOrders } = useOpenOrdersCount();

  const items = useCartStore((s) => s.items);
  const addLine = useCartStore((s) => s.addLine);
  const customer = useCartStore((s) => s.customer);
  const table = useCartStore((s) => s.table);
  const orderNotes = useCartStore((s) => s.orderNotes);
  const voucherCode = useCartStore((s) => s.voucherCode);
  const setVoucherCode = useCartStore((s) => s.setVoucherCode);
  const loyaltyPointsToRedeem = useCartStore((s) => s.loyaltyPointsToRedeem);
  const payments = useCartStore((s) => s.payments);
  const clearAll = useCartStore((s) => s.clearAll);
  const ensureClientRef = useCartStore((s) => s.ensureClientRef);
  const booking = useCartStore((s) => s.booking);
  const releaseBooking = useCartStore((s) => s.releaseBooking);

  const [catalogItems, setCatalogItems] = useState<CatalogItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [channels, setChannels] = useState<PaymentChannel[]>([]);
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [taxes, setTaxes] = useState<Tax[]>([]);
  const [loading, setLoading] = useState(true);
  // Stok outlet aktif untuk tile produk; null = belum/gagal dimuat (tile tanpa angka stok).
  const [stock, setStock] = useState<ReturnType<typeof stockTotals> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  // Tampilan daftar jauh lebih ringkas → muat dua kali lebih banyak per halaman.
  const [productView] = useProductView();
  const pageSize = productView === "list" ? PAGE_SIZE * 2 : PAGE_SIZE;

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [customerModalMode, setCustomerModalMode] = useState<CustomerPickerMode>("pick");
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
  // Alur dua langkah ala Square: keranjang → panel Bayar (metode, kembalian, Simpan).
  const [payOpen, setPayOpen] = useState(false);
  const [voucherModalOpen, setVoucherModalOpen] = useState(false);
  // Tablet/desktop (keranjang di samping): voucher berupa panel mengambang di bar aksi.
  const [voucherPopoverOpen, setVoucherPopoverOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [optionsItem, setOptionsItem] = useState<CatalogItem | null>(null);
  const [scannedVariantId, setScannedVariantId] = useState<string | null>(null);
  const [taxPopoverOpen, setTaxPopoverOpen] = useState(false);

  // Terisi sejak "Simpan Transaksi" ditekan sampai halaman struk terbuka.
  const [checkout, setCheckout] = useState<CheckoutState | null>(null);
  const submitting = checkout !== null;
  const [holding, setHolding] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiClient.get<CatalogItem[]>("/catalog/items"),
      apiClient.get<Category[]>("/catalog/categories"),
      apiClient.get<PaymentChannel[]>("/tenant/payment-channels"),
      apiClient.get<BusinessSettings>("/tenant/settings"),
      apiClient.get<Tax[]>("/tenant/taxes"),
    ])
      .then(([itemsRes, categoriesRes, channelsRes, settingsRes, taxesRes]) => {
        const sellable = sellableCatalog(itemsRes, categoriesRes);
        setCatalogItems(sellable.items);
        setCategories(sellable.categories);
        setChannels(channelsRes);
        setSettings(settingsRes);
        setTaxes(taxesRes);
      })
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : "Gagal memuat data kasir."))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogItems.filter((i) => {
      if (activeCategoryId && i.category_id !== activeCategoryId) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        (i.sku ?? "").toLowerCase().includes(q) ||
        (i.barcode ?? "").toLowerCase().includes(q) ||
        i.variant_barcodes.some((v) => v.barcode.toLowerCase().includes(q))
      );
    });
  }, [catalogItems, query, activeCategoryId]);

  const loadStock = useCallback(async () => {
    if (!activeOutletId) return;
    try {
      setStock(stockTotals(await apiClient.get<InventoryRow[]>(`/inventory?outlet_id=${activeOutletId}`)));
    } catch {
      setStock(null);
    }
  }, [activeOutletId]);

  useEffect(() => {
    void loadStock();
  }, [loadStock]);

  const cartQuantities = useMemo(() => {
    const totals = new Map<string, number>();
    for (const line of items) totals.set(line.item_id, decimal(totals.get(line.item_id) ?? 0).plus(line.quantity).toNumber());
    return totals;
  }, [items]);

  const visibleItems = filtered.slice(0, Math.max(visibleCount, pageSize));
  const activeCategory = activeCategoryId ? categories.find((c) => c.id === activeCategoryId) : undefined;
  const categoryNames = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of catalogItems) {
      if (item.category_id) counts.set(item.category_id, (counts.get(item.category_id) ?? 0) + 1);
    }
    return counts;
  }, [catalogItems]);
  const hasFilter = query.trim().length > 0 || activeCategoryId !== null;
  function resetFilters() {
    setQuery("");
    setActiveCategoryId(null);
  }
  // Thumbnail baris keranjang (warna kategori / foto), sama dengan kartu produk.
  const cartThumbs = useMemo(
    () => new Map(catalogItems.map((i) => [i.id, { categoryId: i.category_id, imageUrl: i.image_url }])),
    [catalogItems],
  );
  const subtotal = cartSubtotal(items);

  // Total final (diskon otomatis, voucher, pajak, pembulatan) dihitung server
  // dengan aturan yang sama seperti saat simpan — ditampilkan sebelum bayar.
  const quoteBody = useMemo(
    () =>
      activeOutletId && items.length > 0
        ? {
            outlet_id: activeOutletId,
            customer_id: customer?.id,
            voucher_code: voucherCode ?? undefined,
            loyalty_points_to_redeem: loyaltyPointsToRedeem || undefined,
            items: items.map(toTransactionLine),
          }
        : null,
    [activeOutletId, items, customer, voucherCode, loyaltyPointsToRedeem],
  );
  const {
    quote,
    loading: quoteLoading,
    error: quoteError,
  } = useCheckoutQuote(quoteBody ? "/transactions/quote" : null, quoteBody);

  function openCustomerModal(mode: CustomerPickerMode) {
    setCustomerModalMode(mode);
    setCustomerModalOpen(true);
  }

  // Item bervarian / bermodifier / harga bebas → pemilih opsi dulu; lainnya langsung masuk.
  function handleAdd(item: CatalogItem) {
    if (tileStock(item, stock, cartQuantities.get(item.id) ?? 0)?.status === "out") {
      toast.error(`Stok ${item.name} habis di outlet ini.`);
      return;
    }
    if (needsOptions(item)) setOptionsItem(item);
    else addLine({ item_id: item.id, name: item.name, unit_price: Number(item.base_price), unit: item.unit, commissionable: isCommissionable(item) });
  }

  // Enter di kolom cari: barcode/SKU persis → tambah; satu-satunya produk yang
  // tampil → tambah juga. false = tidak ada yang cocok (teks dipilih ulang).
  function handleSearchSubmit(): boolean {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    // Barcode varian → langsung varian itu (kecuali masih ada modifier yang harus dipilih).
    for (const item of catalogItems) {
      const variant = item.variant_barcodes.find((v) => v.barcode.toLowerCase() === q);
      if (!variant) continue;
      if (item.modifier_group_count > 0 || item.pricing_type === "open" || item.unit?.allow_decimal) {
        setScannedVariantId(variant.id);
        setOptionsItem(item);
      } else {
        addLine({
          item_id: item.id,
          name: item.name,
          unit_price: addMoney(item.base_price, variant.price_adjustment),
          variant_id: variant.id,
          variant_name: variant.name,
          unit: item.unit,
          commissionable: isCommissionable(item),
        });
      }
      setQuery("");
      return true;
    }
    const exact = catalogItems.find((i) => i.sku?.toLowerCase() === q || i.barcode?.toLowerCase() === q);
    const match = exact ?? (filtered.length === 1 ? filtered[0] : null);
    if (match) {
      handleAdd(match);
      setQuery("");
      return true;
    }
    if (filtered.length === 0) {
      toast.error(`Produk "${query.trim()}" tidak ditemukan.`);
      return false;
    }
    toast.info(`${filtered.length} produk cocok — pilih salah satu dari daftar.`);
    return true;
  }

  const canTransact = items.length > 0 && !!activeOutletId;

  async function handleHoldOrder() {
    if (!activeOutletId || submitting) return;
    if (items.length === 0) {
      toast.info("Keranjang masih kosong — tidak ada order yang bisa ditahan.");
      return;
    }
    setHolding(true);
    setSubmitError(null);
    try {
      await apiClient.post("/transactions/open", {
        client_ref: ensureClientRef("hold"),
        outlet_id: activeOutletId,
        customer_id: customer?.id,
        booking_id: booking?.id,
        dining_table_id: table?.id,
        notes: orderNotes.trim() || undefined,
        items: items.map(toTransactionLine),
      });
      const label = table ? `Order ${table.name}` : "Order";
      clearAll();
      await Promise.all([refreshOpenOrders(), loadStock()]);
      toast.success(`${label} ditahan — lanjutkan dari menu ${settings?.enable_tables ? "Meja / Order" : "Hold Order"}.`);
    } catch (err) {
      // Toast, bukan error di panel bayar: di ponsel panel itu tertutup saat F8/Hold ditekan.
      toast.error(err instanceof ApiError ? err.message : "Gagal menahan order.");
    } finally {
      setHolding(false);
    }
  }

  const handleSubmit = useCallback(
    async (action: "save" | "print" | "wa") => {
      // submitting: F9 ditekan lagi saat transaksi masih disimpan.
      if (!activeOutletId || items.length === 0 || submitting) return;
      // Baris Rp 0 wajar sebagai keadaan sementara (mis. metode kedua ditambah
      // setelah tagihan tertutup) — tidak dikirim, server menolak nominal 0.
      const filledPayments = payments.filter((p) => p.amount > 0);
      if (filledPayments.length === 0) {
        // Hanya bisa terjadi lewat F9 — tombol Simpan nonaktif selama tagihan belum tertutup.
        toast.info(payments.length === 0 ? "Pilih metode pembayaran dulu." : "Isi nominal pembayaran dulu.");
        return;
      }
      setCheckout({ status: "saving", total: quote?.total ?? null });
      setSubmitError(null);
      try {
        const result = await apiClient.post<CreateTransactionResponse>("/transactions", {
          // Sama untuk setiap retry percobaan ini → server tidak membuat transaksi ganda.
          client_ref: ensureClientRef("sale"),
          outlet_id: activeOutletId,
          customer_id: customer?.id,
          booking_id: booking?.id,
          dining_table_id: table?.id,
          notes: orderNotes.trim() || undefined,
          voucher_code: voucherCode ?? undefined,
          loyalty_points_to_redeem: loyaltyPointsToRedeem || undefined,
          items: items.map(toTransactionLine),
          payments: filledPayments.map((p) => ({
            payment_channel_id: p.payment_channel_id,
            amount: p.amount,
            is_receivable: p.is_receivable,
          })),
        });
        // Status "saved" dipasang bersamaan dengan keranjang dikosongkan dan
        // dibiarkan sampai halaman berganti ke struk.
        setCheckout({ status: "saved", total: result.transaction.total, change: result.transaction.change_due });
        clearAll();
        void refreshOpenOrders();
        // paid=1 → layar "Pembayaran berhasil" (kembalian besar + Transaksi baru).
        const extra = action === "print" ? "&print=1" : action === "wa" ? "&share=wa" : "";
        router.push(`/receipt/${result.transaction.id}?paid=1${extra}`);
      } catch (err) {
        setSubmitError(
          isConnectionError(err)
            ? "Koneksi terputus saat menyimpan, jadi belum pasti tersimpan. Tekan Simpan lagi setelah tersambung — transaksi tidak akan tercatat ganda."
            : err instanceof ApiError
              ? err.message
              : "Gagal menyimpan transaksi.",
        );
        setCheckout(null);
      }
    },
    [
      activeOutletId,
      items,
      payments,
      customer,
      table,
      orderNotes,
      voucherCode,
      loyaltyPointsToRedeem,
      booking,
      quote,
      submitting,
      clearAll,
      ensureClientRef,
      refreshOpenOrders,
      router,
    ],
  );

  usePosHotkeys({
    enabled: !customerModalOpen && !tableModalOpen && !voucherModalOpen && !optionsItem,
    // Selama menyimpan, tombol fungsi tetap ditangkap (F5 tidak memuat ulang) tapi tanpa aksi.
    onVoucher: () => {
      if (submitting) return;
      if (window.matchMedia("(min-width: 768px)").matches) setVoucherPopoverOpen((v) => !v);
      else setVoucherModalOpen(true);
    },
    onTax: () => setTaxPopoverOpen((v) => !v),
    onHoldOrder: handleHoldOrder,
    // F9: buka panel Bayar; di dalam panel Bayar, F9 menyimpan transaksi.
    onSubmit: () => {
      if (payOpen) void handleSubmit("save");
      else if (items.length > 0) setPayOpen(true);
    },
  });

  const paymentProps = {
    subtotal,
    taxes,
    rounding: settings?.rounding ?? "none",
    quote,
    quoteLoading,
    quoteError,
    channels,
    kasbonEnabled: !!settings?.enable_kasbon,
    onOpenVoucher: () => setVoucherModalOpen(true),
    onSubmit: handleSubmit,
    submitting,
    error: submitError,
  } as const;
  const totalForButton = quote ? Number(quote.total) : subtotal;
  // Sama dengan judul "Keranjang (n)": jumlah barang, bukan jumlah baris.
  const itemCount = countCartItems(items);

  if (loadError) {
    return <p className="p-4 text-sm text-destructive">{loadError}</p>;
  }

  return (
    // pb-20 menyisakan ruang untuk bar "Bayar" yang menempel di bawah layar ponsel.
    // Tablet & desktop (md+): keranjang di samping, tinggi layar dikunci di bawah
    // topbar (3.5rem tablet, 3.25rem desktop) supaya grid produk dan keranjang
    // menggulung sendiri-sendiri — grid tidak hilang saat keranjang panjang.
    <div className="flex flex-1 flex-col pb-20 md:h-[calc(100dvh-3.5rem)] md:flex-none md:overflow-hidden md:pb-0 lg:h-[calc(100dvh-3.25rem)]">
      {!drawerSession && (
        <div className="no-print mx-3 mt-3 flex items-center gap-3 rounded-xl border border-warning/25 bg-card bg-[linear-gradient(hsl(var(--warning)/0.1),hsl(var(--warning)/0.1))] px-4 py-2 text-sm text-warning">
          <Wallet className="h-4 w-4 shrink-0" />
          <span className="flex-1">Laci belum dibuka — uang tunai belum tercatat ke laci.</span>
          <button
            type="button"
            onClick={() => setShiftDialogOpen(true)}
            className="shrink-0 rounded-md border border-warning/40 px-3 py-1 text-sm font-medium hover:bg-warning/10"
          >
            Buka Shift
          </button>
        </div>
      )}

      {booking && (
        <div className="no-print mx-3 mt-3 flex items-center gap-3 rounded-xl border border-primary/20 bg-card bg-[linear-gradient(hsl(var(--primary)/0.1),hsl(var(--primary)/0.1))] px-4 py-2 text-sm">
          <CalendarClock className="h-4 w-4 shrink-0 text-primary" />
          <span className="flex-1">
            Pembayaran booking <span className="font-semibold">{booking.number}</span>
            {booking.outlet_id !== activeOutletId && " — milik outlet lain, pindah outlet untuk menyimpan."}
          </span>
          <button
            type="button"
            onClick={releaseBooking}
            className="shrink-0 rounded-md border border-border bg-card px-3 py-1 text-sm font-medium hover:bg-accent"
          >
            Lepas booking
          </button>
        </div>
      )}

      {/* Tiga kelompok terpisah: kartu Katalog (cari + kategori), grid produk di
          latar abu-abu, dan kolom kanan (kartu Pelanggan + kartu Keranjang). */}
      <div className="flex min-h-0 flex-1 gap-3 p-3">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <section aria-label="Katalog produk" className="shrink-0 rounded-xl border border-border bg-card p-3 sm:p-4">
            {/* Tablet landscape (layar pendek): judul disembunyikan, ruang untuk grid produk. */}
            <div className="mb-3 hidden items-start justify-between gap-3 sm:flex max-xl:[@media(max-height:46rem)]:!hidden">
              <div className="min-w-0 leading-tight">
                <h1 className="text-base font-semibold">Katalog Produk</h1>
                <p className="mt-0.5 hidden truncate text-xs text-muted-foreground xl:block">
                  Ketuk produk untuk menambahkannya ke keranjang
                </p>
              </div>
              {!loading && (
                <div className="flex shrink-0 items-center gap-2">
                  {hasFilter && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="h-7 rounded-lg px-2 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
                    >
                      Reset filter
                    </button>
                  )}
                  <span className="flex h-7 items-center rounded-full bg-muted px-2.5 text-xs font-medium text-muted-foreground tabular-nums">
                    {hasFilter ? `${filtered.length} dari ${catalogItems.length}` : `${catalogItems.length}`} produk
                  </span>
                </div>
              )}
            </div>
            {/* < xl: cari di atas, chip kategori satu baris penuh di bawahnya; xl+: sebaris. */}
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
              <div className="flex gap-2 xl:w-[25.5rem] xl:shrink-0">
                <PosSearch query={query} onQueryChange={setQuery} onSubmitQuery={handleSearchSubmit} className="flex-1" />
                <ProductViewToggle />
                <PosOrderButtons
                  className="md:hidden"
                  onOpenCustomer={() => openCustomerModal("pick")}
                  onOpenTable={settings?.enable_tables ? () => setTableModalOpen(true) : undefined}
                />
              </div>
              <CategoryChips
                className="xl:flex-1"
                categories={categories}
                activeCategoryId={activeCategoryId}
                onSelect={setActiveCategoryId}
                counts={categoryCounts}
                totalCount={catalogItems.length}
              />
            </div>
          </section>

          <div className="min-h-0 flex-1 md:-mr-3 md:overflow-y-auto md:overscroll-contain md:pr-3">
            <ProductGrid
              items={visibleItems}
              onAdd={handleAdd}
              loading={loading}
              stock={stock}
              cartQuantities={cartQuantities}
              categoryNames={categoryNames}
              emptyHint={
                query.trim()
                  ? `Tidak ada yang cocok dengan “${query.trim()}”${activeCategory ? ` di ${activeCategory.name}` : ""}.`
                  : activeCategory
                    ? `Belum ada produk di kategori ${activeCategory.name}.`
                    : undefined
              }
              onResetFilters={hasFilter ? resetFilters : undefined}
            />
            {!loading && visibleItems.length < filtered.length && (
              <button
                type="button"
                onClick={() => setVisibleCount((v) => Math.max(v, pageSize) + pageSize)}
                className="mx-auto mt-4 block rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-accent"
              >
                Tampilkan lebih banyak
              </button>
            )}
          </div>

          {/* Bar aksi di bawah kolom produk saja — kolom keranjang tetap setinggi layar. */}
          <PosActionBar
            taxes={taxes}
            taxPopoverOpen={taxPopoverOpen}
            onTaxPopoverChange={setTaxPopoverOpen}
            voucherOpen={voucherPopoverOpen}
            onVoucherOpenChange={setVoucherPopoverOpen}
            voucherProps={{
              code: voucherCode,
              onChange: setVoucherCode,
              hasItems: items.length > 0,
              quote,
              quoteLoading,
              quoteError,
              onPickCustomer: customer ? undefined : () => openCustomerModal("pick"),
            }}
            voucher={voucherState({
              code: voucherCode,
              hasItems: items.length > 0,
              quote,
              loading: quoteLoading,
              error: quoteError,
            })}
            onHoldOrder={handleHoldOrder}
            holding={holding}
            quote={quote}
            openOrdersCount={openOrdersCount}
            heldOrdersLabel={settings?.enable_tables ? "Meja / Order" : "Order ditahan"}
          />
        </div>

        {/* Kolom kanan — tablet & desktop: baris Pelanggan, lalu kartu Keranjang dengan tombol Bayar selalu di dasar */}
        <div className="hidden w-[18.5rem] shrink-0 flex-col gap-3 md:flex lg:w-[20rem] xl:w-[23.75rem]">
          <CustomerCard
            onPick={() => openCustomerModal("pick")}
            onCreate={() => openCustomerModal("create")}
            onOpenTable={settings?.enable_tables ? () => setTableModalOpen(true) : undefined}
          />
          <section aria-label="Keranjang" className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card">
            {/* Hanya daftar barang yang menggulung; voucher & rincian + Bayar menempel di dasar. */}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
              <PosCart quotedLines={quote?.lines} thumbs={cartThumbs} />
            </div>
            <PaymentPanel section="summary" voucherInSummary={false} {...paymentProps} />
            <div className="shrink-0 border-t border-border p-3 xl:p-4">
              <PayButton total={totalForButton} disabled={!canTransact} onClick={() => setPayOpen(true)} />
            </div>
          </section>
        </div>
      </div>


      {/* Tombol Bayar — ponsel */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card p-3 md:hidden">
        <button
          type="button"
          disabled={!canTransact}
          onClick={() => setMobileCartOpen(true)}
          className="flex w-full items-center justify-between rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          <span className="flex items-center gap-2">
            <ShoppingCart className="h-4 w-4" />
            {itemCount > 0 ? `${itemCount} barang` : "Keranjang kosong"}
          </span>
          <span className="tabular-nums">{formatCurrency(totalForButton)}</span>
        </button>
      </div>

      {/* Keranjang + bayar — ponsel/tablet kecil (bottom sheet dari Modal: focus trap, Escape, kunci scroll) */}
      <Modal
        open={mobileCartOpen}
        onClose={() => setMobileCartOpen(false)}
        title="Keranjang"
        className="max-h-[92dvh]"
        bodyClassName="p-0"
      >
        <PosCart quotedLines={quote?.lines} thumbs={cartThumbs} />
        <PaymentPanel section="summary" {...paymentProps} />
        <div className="px-4 pb-2">
          <PayButton
            total={totalForButton}
            disabled={!canTransact}
            onClick={() => {
              setMobileCartOpen(false);
              setPayOpen(true);
            }}
          />
        </div>
        {/* Ponsel: bar aksi bawah disembunyikan — Hold Order dipindah ke sini (voucher ada di keranjang & panel bayar). */}
        {items.length > 0 && (
          <div className="border-t border-border p-4">
            <button
              type="button"
              disabled={holding}
              onClick={() => {
                setMobileCartOpen(false);
                void handleHoldOrder();
              }}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-border text-sm font-medium hover:bg-muted disabled:opacity-50"
            >
              <PauseCircle className="h-4 w-4" />
              {holding ? "Menahan..." : "Hold Order"}
            </button>
          </div>
        )}
      </Modal>
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Pembayaran"
        // Keranjang sudah kosong saat status "saved" — keterangannya disembunyikan.
        description={
          checkout
            ? undefined
            : [`${itemCount} barang`, customer ? customer.name : "Pelanggan umum", ...(table ? [table.name] : [])].join(
                " · ",
              )
        }
        dismissible={!submitting}
        className="sm:max-w-lg md:h-[min(48rem,calc(100dvh-2rem))] md:max-h-[calc(100dvh-2rem)] md:max-w-4xl"
        bodyClassName="p-0 md:overflow-hidden"
      >
        {checkout && <CheckoutProgress state={checkout} />}
        {/* Disembunyikan, bukan dilepas: bila gagal, isian pembayaran kembali apa adanya. */}
        <div className={checkout ? "hidden" : "contents"}>
          <PaymentPanel section="payment" {...paymentProps} />
        </div>
      </Modal>
      <OpenShiftDialog open={shiftDialogOpen} onClose={() => setShiftDialogOpen(false)} />

      <CustomerPickerModal
        open={customerModalOpen}
        initialMode={customerModalMode}
        onClose={() => setCustomerModalOpen(false)}
      />
      <TablePickerModal open={tableModalOpen} onClose={() => setTableModalOpen(false)} />
      <VoucherModal
        open={voucherModalOpen}
        onClose={() => setVoucherModalOpen(false)}
        code={voucherCode}
        onChange={setVoucherCode}
        hasItems={items.length > 0}
        quote={quote}
        quoteLoading={quoteLoading}
        quoteError={quoteError}
        onPickCustomer={customer ? undefined : () => openCustomerModal("pick")}
      />
      <ItemOptionsModal
        item={optionsItem}
        initialVariantId={scannedVariantId}
        onClose={() => {
          setOptionsItem(null);
          setScannedVariantId(null);
        }}
        onAdd={(line) => {
          addLine(line);
          setOptionsItem(null);
          setScannedVariantId(null);
        }}
      />
    </div>
  );
}

// Tombol utama kolom keranjang (ala "Charge" Square): total selalu terlihat.
function PayButton({ total, disabled, onClick }: { total: number; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex h-14 w-full items-center justify-between rounded-lg bg-primary px-5 text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
    >
      <span className="flex items-center gap-2 text-base font-semibold">
        Bayar
        <Kbd className="border-primary-foreground/30 bg-primary-foreground/10 text-primary-foreground">F9</Kbd>
      </span>
      <span className="text-xl font-bold">{formatCurrency(total)}</span>
    </button>
  );
}
