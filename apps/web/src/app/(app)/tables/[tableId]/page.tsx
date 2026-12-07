"use client";

import { Skeleton, SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, CalendarCheck, ChevronLeft, ChevronRight, LayoutGrid, ReceiptText, ShoppingBag, StickyNote, UserRound, X } from "lucide-react";
import { ProductGrid } from "@/components/product-grid";
import { ProductViewToggle } from "@/components/pos/product-view-toggle";
import { CartItemRow } from "@/components/cart-item-row";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { Page } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { NumberStepper } from "@/components/ui/number-stepper";
import { SearchInput } from "@/components/ui/search-input";
import { VoidDialog } from "@/components/pos/void-dialog";
import { CategoryChips } from "@/components/pos/category-chips";
import { CustomerPickerModal } from "@/components/pos/customer-picker-modal";
import { AddItemsModal } from "@/components/orders/add-items-modal";
import { BillPaymentModal } from "@/components/orders/bill-payment-modal";
import { BillDetail, BillDetailSkeleton } from "@/components/orders/bill-detail";
import { CustomerAvatar } from "@/components/orders/held-order-card";
import { TableStatusPill } from "@/components/tables/table-card";
import { SeatingModal } from "@/components/tables/seating-modal";
import { apiClient, ApiError } from "@/lib/api-client";
import { getUser } from "@/lib/auth";
import { formatCurrency } from "@/lib/format";
import { decimal } from "@/lib/money";
import { sellableCatalog } from "@/lib/catalog";
import { stockTotals } from "@/lib/pos-stock";
import { useCheckoutQuote } from "@/lib/hooks/use-checkout-quote";
import { MANAGEMENT_ROLES } from "@/lib/hooks/use-management-guard";
import { useOpenOrdersCount } from "@/lib/hooks/use-open-orders-count";
import { PERMISSIONS, usePermissions } from "@/lib/hooks/use-permissions";
import { toast } from "@/lib/stores/toast-store";
import { cn, newClientRef } from "@/lib/utils";
import { cartSubtotal } from "@/lib/stores/cart-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import {
  addCartLine,
  countCartItems,
  isCommissionable,
  setCartLineQuantity,
  setCartLineStaff,
  toTransactionLine,
  type CartItem,
} from "@/lib/cart-lines";
import { ItemOptionsModal, needsOptions } from "@/components/pos/item-options-modal";
import { useActiveOutlet, useOutletStore } from "@/lib/stores/outlet-store";
import { shortOrderNumber } from "@/lib/held-orders";
import { effectiveTableStatus, tableDetails } from "@/lib/tables";
import type { CatalogItem, Category, Customer, DiningTable, InventoryRow, OpenBillTransaction, PaymentChannel } from "@/lib/types";

export default function TableBillPage({ params }: { params: Promise<{ tableId: string }> }) {
  const { tableId } = use(params);
  const router = useRouter();
  // "/tables/order-<id>" = order yang ditahan tanpa meja (F8 di kasir).
  const walkInBillId = tableId.startsWith("order-") ? tableId.slice("order-".length) : null;

  const outlet = useActiveOutlet();
  const outletsLoaded = useOutletStore((s) => s.loaded);
  const [table, setTable] = useState<DiningTable | null>(null);
  const [bill, setBill] = useState<OpenBillTransaction | null>(null);
  const [catalogItems, setCatalogItems] = useState<CatalogItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  // Thumbnail baris pesanan (warna kategori / foto), sama dengan kartu produk.
  const thumbs = useMemo(
    () => new Map(catalogItems.map((i) => [i.id, { categoryId: i.category_id, imageUrl: i.image_url }])),
    [catalogItems],
  );
  const commissionableItemIds = useMemo(
    () => new Set(catalogItems.filter(isCommissionable).map((item) => item.id)),
    [catalogItems],
  );
  const [channels, setChannels] = useState<PaymentChannel[]>([]);
  // Stok outlet untuk kartu menu (sisa / habis), sama dengan kasir; null = tanpa info stok.
  const [stock, setStock] = useState<ReturnType<typeof stockTotals> | null>(null);
  const settings = useBusinessSettings();
  const tablesEnabled = !!settings?.enable_tables;
  const { refresh: refreshOpenOrders } = useOpenOrdersCount();
  const [canManage, setCanManage] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Buka meja: tamu, pelanggan, catatan, pesanan awal (boleh kosong — pesanan menyusul).
  const [guestCount, setGuestCount] = useState(2);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [notes, setNotes] = useState("");
  const [notesOpen, setNotesOpen] = useState(false);
  const [pending, setPending] = useState<CartItem[]>([]);
  const [optionsItem, setOptionsItem] = useState<CatalogItem | null>(null);
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [addingItems, setAddingItems] = useState(false);
  const [payingOpen, setPayingOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [seatingOpen, setSeatingOpen] = useState(false);
  const permissions = usePermissions();
  // Idempotency key buka meja — dipakai ulang bila request diulang setelah gagal/putus.
  const openBillRef = useRef<string | null>(null);

  useEffect(() => {
    const user = getUser();
    setCanManage(!!user && MANAGEMENT_ROLES.includes(user.role));
  }, []);

  // Sama dengan layar kasir: item bervarian/bermodifier/harga bebas → pemilih opsi dulu.
  function handleAddPending(item: CatalogItem) {
    if (needsOptions(item)) setOptionsItem(item);
    else {
      setPending((p) =>
        addCartLine(p, { item_id: item.id, name: item.name, unit_price: Number(item.base_price), unit: item.unit, commissionable: isCommissionable(item) }),
      );
    }
  }

  // Total bila order ditutup SEKARANG (diskon otomatis/promo jam, pajak, pembulatan) —
  // ditampilkan di ringkasan; modal Bayar menghitung ulang dengan voucher/poin.
  const { quote: summaryQuote, loading: summaryQuoteLoading } = useCheckoutQuote(
    // ?v= hanya kunci cache hook: total berubah (item ditambah) → minta quote ulang.
    bill ? `/transactions/${bill.id}/quote?v=${bill.total}` : null,
    {},
  );

  // Jam dinding untuk "sudah berapa lama" — diperbarui tiap menit.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  async function loadAll(silent = false) {
    if (!outlet) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [tables, bills, items, paymentChannels, categoryList, inventory] = await Promise.all([
        walkInBillId ? Promise.resolve([]) : apiClient.get<DiningTable[]>(`/tenant/outlets/${outlet.id}/tables`),
        apiClient.get<OpenBillTransaction[]>(`/transactions/open?outlet_id=${outlet.id}`),
        apiClient.get<CatalogItem[]>("/catalog/items"),
        apiClient.get<PaymentChannel[]>("/tenant/payment-channels"),
        apiClient.get<Category[]>("/catalog/categories").catch(() => [] as Category[]),
        walkInBillId ? Promise.resolve(null) : apiClient.get<InventoryRow[]>(`/inventory?outlet_id=${outlet.id}`).catch(() => null),
      ]);
      setStock(inventory ? stockTotals(inventory) : null);
      const found = walkInBillId ? null : (tables.find((t) => t.id === tableId) ?? null);
      setTable(found);
      setBill(bills.find((b) => (walkInBillId ? b.id === walkInBillId : b.dining_table_id === tableId)) ?? null);
      // Bahan baku bukan menu — tidak ditawarkan di katalog meja / tambah item.
      const menu = sellableCatalog(items, categoryList);
      setCatalogItems(menu.items);
      setCategories(menu.categories);
      setChannels(paymentChannels);
      if (found?.capacity && !silent) setGuestCount(Math.min(2, found.capacity));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat data meja.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (outlet) loadAll();
    else if (outletsLoaded) setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableId, outlet?.id, outletsLoaded]);

  async function handleOpenBill() {
    if (!outlet || !table) return;
    setSubmitting(true);
    setError(null);
    try {
      openBillRef.current ??= newClientRef();
      await apiClient.post("/transactions/open", {
        client_ref: openBillRef.current,
        outlet_id: outlet.id,
        dining_table_id: tableId,
        guest_count: guestCount,
        customer_id: customer?.id,
        notes: notes.trim() || undefined,
        items: pending.length ? pending.map(toTransactionLine) : undefined,
      });
      openBillRef.current = null;
      setPending([]);
      setNotes("");
      toast.success(`${table.name} dibuka${pending.length ? "" : " — pesanan bisa ditambah kapan saja"}.`);
      void refreshOpenOrders();
      await loadAll(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal membuka meja.");
      // Meja bisa saja baru dibuka kasir lain — tampilkan keadaan terbaru.
      if (err instanceof ApiError && err.status === 409) void loadAll(true);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddItems(lines: CartItem[]): Promise<boolean> {
    if (!bill || lines.length === 0) return false;
    setSubmitting(true);
    setAddError(null);
    try {
      await apiClient.post(`/transactions/${bill.id}/items`, { items: lines.map(toTransactionLine) });
      setAddingItems(false);
      toast.success(`${lines.length} item ditambahkan ke ${orderLabel}.`);
      await loadAll(true);
      return true;
    } catch (err) {
      setAddError(err instanceof ApiError ? err.message : "Gagal menambah item.");
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function activateTable() {
    if (!outlet || !table) return;
    try {
      const saved = await apiClient.patch<DiningTable>(`/tenant/outlets/${outlet.id}/tables/${table.id}`, { status: "available" });
      setTable(saved);
      toast.success(`${saved.name} aktif lagi.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mengaktifkan meja.");
    }
  }

  const orderLabel = table ? table.name : `Order ${shortOrderNumber(bill?.transaction_number ?? "")}`;

  // Kartu "Bayar" di denah / daftar Hold Order membuka halaman ini dengan ?bayar=1.
  const autoPayHandled = useRef(false);
  useEffect(() => {
    if (loading || !bill || autoPayHandled.current) return;
    autoPayHandled.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get("bayar") === "1") {
      setPayingOpen(true);
      router.replace(window.location.pathname, { scroll: false });
    }
  }, [loading, bill, router]);

  // F9 = Bayar (sama dengan kasir); di dalam modal Bayar, F9 = simpan.
  useEffect(() => {
    if (!bill || payingOpen || addingItems || cancelOpen || seatingOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "F9") return;
      e.preventDefault();
      setPayingOpen(true);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bill, payingOpen, addingItems, cancelOpen, seatingOpen]);

  // Katalog buka meja: cari + kategori (sama dengan kasir).
  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogItems.filter((i) => {
      if (categoryId && i.category_id !== categoryId) return false;
      if (!q) return true;
      return [i.name, i.sku, i.barcode].some((text) => text?.toLowerCase().includes(q));
    });
  }, [catalogItems, query, categoryId]);
  const categoryNames = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of catalogItems) if (item.category_id) counts.set(item.category_id, (counts.get(item.category_id) ?? 0) + 1);
    return counts;
  }, [catalogItems]);
  const pendingQuantities = useMemo(() => {
    const totals = new Map<string, number>();
    for (const line of pending) totals.set(line.item_id, decimal(totals.get(line.item_id) ?? 0).plus(line.quantity).toNumber());
    return totals;
  }, [pending]);

  const backHref = walkInBillId ? "/tables?tab=order" : "/tables";
  const backLabel = walkInBillId && !tablesEnabled ? "Kembali ke Hold Order" : "Kembali ke Meja & Order";

  if (loading) {
    return (
      <Page width="full">
        <div className="flex flex-col gap-3" aria-hidden>
          <Skeleton className="h-4 w-36" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-7 w-44" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
        </div>
        {walkInBillId ? (
          <BillDetailSkeleton />
        ) : (
          // Meja: belum tahu ada bill atau tidak — bentuk "buka meja" (katalog + panel buka meja).
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
              <Skeleton className="h-10 w-full max-w-md rounded-xl" />
              <ProductGrid items={[]} onAdd={() => {}} loading />
            </div>
            <SkeletonRegion label="Memuat data meja" className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-14 w-full rounded-xl" />
              <Skeleton className="h-14 w-full rounded-xl" />
              <SkeletonRows rows={2} className="-mx-4" />
              <Skeleton className="h-12 w-full rounded-xl" />
            </SkeletonRegion>
          </div>
        )}
      </Page>
    );
  }

  if (walkInBillId && !bill) {
    return (
      <Page width="narrow">
        <PageHeader title="Order tidak ditemukan" backHref={backHref} backLabel={backLabel} />
        <EmptyState
          icon={ReceiptText}
          title="Order ini sudah tidak aktif"
          description={error ?? "Order mungkin sudah dibayar, dibatalkan, atau didudukkan ke meja dari perangkat lain."}
          action={
            <Link href={backHref} className="text-sm font-medium text-primary hover:underline">
              Lihat order yang masih ditahan
            </Link>
          }
        />
      </Page>
    );
  }

  if (!walkInBillId && !table) {
    return (
      <Page width="narrow">
        <PageHeader title="Meja tidak ditemukan" backHref="/tables" backLabel="Kembali ke Meja & Order" />
        <EmptyState
          icon={LayoutGrid}
          title="Meja ini tidak ada di outlet yang dipilih"
          description={error ?? "Mungkin meja milik outlet lain — ganti outlet di bagian atas, atau kembali ke denah."}
        />
      </Page>
    );
  }

  const status = table ? effectiveTableStatus(table, bill ?? undefined) : null;
  const subtotal = cartSubtotal(pending);
  const overCapacity = !!table?.capacity && guestCount > table.capacity;

  return (
    <Page width="full">
      {/* Judul: nama meja + status + detail; order ditahan memakai nomor order. */}
      <header className="flex flex-col gap-3">
        <Link
          href={backHref}
          className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          {backLabel}
        </Link>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{orderLabel}</h1>
          {status && <TableStatusPill status={status} />}
        </div>
        <p className="-mt-2 text-sm text-muted-foreground">
          {table
            ? [tableDetails(table) || null, bill ? `Open bill ${bill.transaction_number}` : null].filter(Boolean).join(" · ") ||
              "Meja"
            : [bill?.transaction_number, "Order yang ditahan dari kasir"].filter(Boolean).join(" · ")}
        </p>
      </header>

      {error && <ErrorBanner message={error} />}

      {bill ? (
        <BillDetail
          bill={bill}
          table={table}
          now={now}
          thumbs={thumbs}
          closeQuote={summaryQuote}
          quoteLoading={summaryQuoteLoading}
          canVoid={!!permissions?.includes(PERMISSIONS.VOID_TRANSACTION)}
          onPay={() => setPayingOpen(true)}
          onAddItems={() => setAddingItems(true)}
          onCancel={() => setCancelOpen(true)}
          onSeating={table || tablesEnabled ? () => setSeatingOpen(true) : undefined}
        />
      ) : status === "inactive" ? (
        <EmptyState
          icon={LayoutGrid}
          title="Meja ini nonaktif"
          description={
            canManage
              ? "Meja nonaktif tidak bisa dibuka dan tidak muncul sebagai pilihan. Aktifkan lagi bila meja dipakai."
              : "Meja nonaktif tidak bisa dibuka. Minta pemilik atau manajer mengaktifkannya."
          }
          action={canManage ? <Button size="sm" onClick={() => void activateTable()}>Aktifkan meja</Button> : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start 2xl:grid-cols-[minmax(0,1fr)_24rem]">
          {/* Katalog menu */}
          <section aria-labelledby="menu-title" className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
              <div className="leading-tight xl:mr-auto">
                <h2 id="menu-title" className="text-base font-semibold">
                  Pesanan awal
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Ketuk menu untuk menambah — boleh dilewati.</p>
              </div>
              <div className="flex w-full gap-2 xl:max-w-[26rem]">
                <SearchInput
                  value={query}
                  onChange={setQuery}
                  label="Cari menu"
                  placeholder="Cari menu, SKU, atau barcode…"
                  className="min-w-0 flex-1"
                />
                <ProductViewToggle size="sm" />
              </div>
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
            <ProductGrid
              items={filteredItems}
              onAdd={handleAddPending}
              stock={stock}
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
          </section>

          {/* Panel buka meja */}
          <aside
            aria-labelledby="open-title"
            className="flex flex-col rounded-2xl border border-border bg-card lg:sticky lg:top-4 lg:max-h-[calc(100dvh-6rem)]"
          >
            <div className="border-b border-border px-4 py-3">
              <h2 id="open-title" className="text-base font-semibold">
                Buka {table!.name}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Tagihan tetap terbuka sampai tamu membayar.</p>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-4">
              {status === "reserved" && (
                <p className="flex items-start gap-2 rounded-lg bg-info/10 px-3 py-2 text-sm">
                  <CalendarCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-info" />
                  Meja ini ditandai dipesan. Pastikan yang datang tamu reservasinya.
                </p>
              )}

              <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5">
                <div className="min-w-0">
                  <Label htmlFor="guest_count">Jumlah tamu</Label>
                  <p className="text-xs text-muted-foreground">{table!.capacity ? `${table!.capacity} kursi` : "Kapasitas belum diisi"}</p>
                </div>
                <NumberStepper id="guest_count" value={guestCount} min={1} max={100} onChange={setGuestCount} label="jumlah tamu" />
              </div>
              {overCapacity && (
                <p className="-mt-1 flex items-start gap-2 text-xs text-warning">
                  <AlertTriangle aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" />
                  Melebihi jumlah kursi — tambah kursi atau pindah ke meja yang lebih besar.
                </p>
              )}

              {/* Pelanggan (opsional): poin, kasbon, dan riwayat tercatat atas namanya. */}
              {customer ? (
                <div className="flex items-center gap-3 rounded-xl border border-border px-3 py-2.5">
                  <CustomerAvatar name={customer.name} className="h-9 w-9" />
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="truncate text-sm font-semibold">{customer.name}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {[customer.phone, `${customer.loyalty_points.toLocaleString("id-ID")} poin`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCustomer(null)}
                    aria-label="Lepas pelanggan"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="flex items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-left transition-colors hover:border-primary/40"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <UserRound className="h-[18px] w-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block text-sm font-medium">Pelanggan umum</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">Pilih pelanggan (opsional)</span>
                  </span>
                  <ChevronRight aria-hidden className="h-4 w-4 text-muted-foreground" />
                </button>
              )}

              {notesOpen || notes ? (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="bill-notes">Catatan order</Label>
                  <textarea
                    id="bill-notes"
                    autoFocus={!notes}
                    rows={2}
                    maxLength={1000}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Mis. ulang tahun, alergi kacang, minta kursi bayi"
                    className="w-full resize-none rounded-xl border border-input bg-card px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setNotesOpen(true)}
                  className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  <StickyNote className="h-4 w-4" /> Tambah catatan order
                </button>
              )}

              <div className="flex items-center justify-between border-t border-border pt-3">
                <p className="text-sm font-semibold">
                  Pesanan{pending.length > 0 && <span className="font-normal text-muted-foreground"> · {countCartItems(pending)} barang</span>}
                </p>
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
              {pending.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-xl bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground">
                  <ShoppingBag aria-hidden className="h-7 w-7 text-muted-foreground/50" />
                  Belum ada pesanan. Meja tetap bisa dibuka dulu — pesanan menyusul.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {pending.map((item) => (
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
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 border-t border-border p-4">
              <div className="flex items-baseline justify-between text-sm">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="font-semibold tabular-nums">{formatCurrency(subtotal)}</span>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleOpenBill()}
                className={cn(
                  "flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-semibold text-primary-foreground shadow-sm shadow-primary/25 transition-opacity hover:opacity-90",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60",
                )}
              >
                {submitting ? "Membuka..." : pending.length ? `Buka meja · ${formatCurrency(subtotal)}` : "Buka meja tanpa pesanan"}
              </button>
              <p className="text-center text-xs text-muted-foreground">Pajak & diskon dihitung saat pembayaran.</p>
            </div>
          </aside>
        </div>
      )}

      {bill && (
        <>
          <AddItemsModal
            open={addingItems}
            onClose={() => setAddingItems(false)}
            orderLabel={orderLabel}
            catalogItems={catalogItems}
            categories={categories}
            submitting={submitting}
            error={addError}
            onSubmit={handleAddItems}
          />
          <BillPaymentModal
            open={payingOpen}
            onClose={() => setPayingOpen(false)}
            bill={bill}
            title={orderLabel}
            channels={channels}
            kasbonEnabled={!!settings?.enable_kasbon}
            commissionableItemIds={commissionableItemIds}
            onPaid={(transactionId, action) => {
              void refreshOpenOrders();
              const extra = action === "print" ? "&print=1" : action === "wa" ? "&share=wa" : "";
              router.replace(`/receipt/${transactionId}?paid=1&from=hold${extra}`);
            }}
          />
          <VoidDialog
            open={cancelOpen}
            transactionId={bill.id}
            title={table ? "Batalkan bill meja ini?" : "Batalkan order ini?"}
            description={
              table
                ? "Semua pesanan di bill ini dibatalkan, stoknya dikembalikan, dan meja kembali tersedia."
                : "Semua pesanan di order ini dibatalkan dan stoknya dikembalikan. Tindakan ini tercatat di log audit."
            }
            confirmLabel={table ? "Batalkan Bill" : "Batalkan Order"}
            onClose={() => setCancelOpen(false)}
            onVoided={() => {
              void refreshOpenOrders();
              toast.success(table ? `Bill ${table.name} dibatalkan.` : `Order ${bill.transaction_number} dibatalkan.`);
              router.replace(backHref);
            }}
          />
          {outlet && (
            <SeatingModal
              open={seatingOpen}
              onClose={() => setSeatingOpen(false)}
              outletId={outlet.id}
              bill={bill}
              currentTable={table}
              onSaved={(next, message) => {
                setSeatingOpen(false);
                toast.success(message);
                if (next && next.id !== table?.id) {
                  // Halaman mengikuti meja barunya.
                  router.replace(`/tables/${next.id}`);
                } else {
                  void loadAll(true);
                }
              }}
            />
          )}
        </>
      )}
      <ItemOptionsModal
        item={optionsItem}
        onClose={() => setOptionsItem(null)}
        onAdd={(line) => {
          setPending((p) => addCartLine(p, line));
          setOptionsItem(null);
        }}
      />
      {!bill && (
        <CustomerPickerModal
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          selection={{
            selected: customer ? { id: customer.id, name: customer.name ?? "Pelanggan" } : null,
            onSelect: (picked) => {
              setCustomer(picked);
              setPickerOpen(false);
            },
            createHint: `Langsung dicatat sebagai pelanggan ${table?.name ?? "meja ini"}.`,
            clearLabel: "Lepas pelanggan",
          }}
        />
      )}
    </Page>
  );
}
