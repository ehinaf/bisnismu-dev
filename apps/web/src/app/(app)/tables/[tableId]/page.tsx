"use client";

import { Skeleton, SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ProductGrid } from "@/components/product-grid";
import { CartItemRow } from "@/components/cart-item-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { Page } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/empty-state";
import { VoidDialog } from "@/components/pos/void-dialog";
import { AddItemsModal } from "@/components/orders/add-items-modal";
import { BillPaymentModal } from "@/components/orders/bill-payment-modal";
import { BillDetail, BillDetailSkeleton } from "@/components/orders/bill-detail";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { useCheckoutQuote } from "@/lib/hooks/use-checkout-quote";
import { useOpenOrdersCount } from "@/lib/hooks/use-open-orders-count";
import { PERMISSIONS, usePermissions } from "@/lib/hooks/use-permissions";
import { toast } from "@/lib/stores/toast-store";
import { newClientRef } from "@/lib/utils";
import { cartSubtotal } from "@/lib/stores/cart-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { addCartLine, isCommissionable, setCartLineQuantity, setCartLineStaff, toTransactionLine, type CartItem } from "@/lib/cart-lines";
import { ItemOptionsModal, needsOptions } from "@/components/pos/item-options-modal";
import { useActiveOutlet, useOutletStore } from "@/lib/stores/outlet-store";
import { ReceiptText } from "lucide-react";
import { shortOrderNumber } from "@/lib/held-orders";
import Link from "next/link";
import type { CatalogItem, Category, DiningTable, OpenBillTransaction, PaymentChannel } from "@/lib/types";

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
  const [categories, setCategories] = useState<Category[]>([]);
  const settings = useBusinessSettings();
  const { refresh: refreshOpenOrders } = useOpenOrdersCount();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [guestCount, setGuestCount] = useState("2");
  const [pending, setPending] = useState<CartItem[]>([]);
  const [optionsItem, setOptionsItem] = useState<CatalogItem | null>(null);

  // Sama dengan layar kasir: item bervarian/bermodifier/harga bebas → pemilih opsi dulu.
  function handleAddPending(item: CatalogItem) {
    if (needsOptions(item)) setOptionsItem(item);
    else {
      setPending((p) =>
        addCartLine(p, { item_id: item.id, name: item.name, unit_price: Number(item.base_price), unit: item.unit, commissionable: isCommissionable(item) }),
      );
    }
  }
  const [addingItems, setAddingItems] = useState(false);

  const [payingOpen, setPayingOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const permissions = usePermissions();
  // Idempotency key buka meja — dipakai ulang bila request diulang setelah gagal/putus.
  const openBillRef = useRef<string | null>(null);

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

  async function loadAll() {
    if (!outlet) return;
    setLoading(true);
    setError(null);
    try {
      const [tables, bills, items, paymentChannels, categoryList] = await Promise.all([
        walkInBillId ? Promise.resolve([]) : apiClient.get<DiningTable[]>(`/tenant/outlets/${outlet.id}/tables`),
        apiClient.get<OpenBillTransaction[]>(`/transactions/open?outlet_id=${outlet.id}`),
        apiClient.get<CatalogItem[]>("/catalog/items"),
        apiClient.get<PaymentChannel[]>("/tenant/payment-channels"),
        apiClient.get<Category[]>("/catalog/categories").catch(() => [] as Category[]),
      ]);
      setTable(walkInBillId ? null : (tables.find((t) => t.id === tableId) ?? null));
      setBill(
        bills.find((b) => (walkInBillId ? b.id === walkInBillId : b.dining_table_id === tableId)) ?? null,
      );
      setCatalogItems(items);
      setChannels(paymentChannels);
      setCategories(categoryList);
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
    if (!outlet || pending.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      openBillRef.current ??= newClientRef();
      await apiClient.post("/transactions/open", {
        client_ref: openBillRef.current,
        outlet_id: outlet.id,
        dining_table_id: tableId,
        guest_count: guestCount ? Number(guestCount) : undefined,
        items: pending.map(toTransactionLine),
      });
      setPending([]);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal membuka meja.");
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
      await loadAll();
      return true;
    } catch (err) {
      setAddError(err instanceof ApiError ? err.message : "Gagal menambah item.");
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  const orderLabel = table ? table.name : `Order ${shortOrderNumber(bill?.transaction_number ?? "")}`;

  // Kartu "Bayar" di daftar Hold Order membuka halaman ini dengan ?bayar=1.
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
    if (!bill || payingOpen || addingItems || cancelOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "F9") return;
      e.preventDefault();
      setPayingOpen(true);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bill, payingOpen, addingItems, cancelOpen]);

  if (loading) {
    return (
      <Page width="full">
        {/* Judul: tautan kembali + judul + deskripsi, sama dengan PageHeader. */}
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
          // Meja: belum tahu ada bill atau tidak — bentuk "buka meja" (katalog + pesanan awal).
          <div className="flex flex-1 flex-col gap-4 lg:flex-row">
            <div className="flex-1">
              <ProductGrid items={[]} onAdd={() => {}} loading />
            </div>
            <SkeletonRegion
              label="Memuat data meja"
              className="flex w-full flex-col gap-3 border-t border-border bg-card p-4 lg:w-80 lg:border-l lg:border-t-0"
            >
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="mt-2 h-4 w-28" />
              <SkeletonRows rows={3} className="-mx-4" />
            </SkeletonRegion>
          </div>
        )}
      </Page>
    );
  }
  if (walkInBillId && !bill) {
    return (
      <Page width="narrow">
        <PageHeader title="Order tidak ditemukan" backHref="/tables" backLabel="Kembali ke Hold Order" />
        <EmptyState
          icon={ReceiptText}
          title="Order ini sudah tidak aktif"
          description={error ?? "Order mungkin sudah dibayar atau dibatalkan dari perangkat lain."}
          action={
            <Link href="/tables" className="text-sm font-medium text-primary hover:underline">
              Lihat order yang masih ditahan
            </Link>
          }
        />
      </Page>
    );
  }
  if (!walkInBillId && !table) return <p className="p-4 text-sm text-destructive">Meja tidak ditemukan.</p>;

  return (
    <Page width="full">
      <PageHeader
        title={table?.name ?? `Order ${shortOrderNumber(bill?.transaction_number ?? "")}`}
        description={
          table
            ? [table.area, bill ? `Open bill ${bill.transaction_number}` : "Belum ada pesanan"].filter(Boolean).join(" · ")
            : [bill?.transaction_number, "Order yang ditahan dari kasir"].filter(Boolean).join(" · ")
        }
        backHref="/tables"
        backLabel={table ? "Kembali ke Meja" : settings?.enable_tables ? "Kembali ke Meja & Order" : "Kembali ke Hold Order"}
      />

      {error && <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}

      {!bill ? (
        <div className="flex flex-1 flex-col gap-4 lg:flex-row">
          <div className="flex-1">
            <ProductGrid items={catalogItems} onAdd={handleAddPending} />
          </div>
          <aside className="flex w-full flex-col gap-3 border-t border-border bg-card p-4 lg:w-80 lg:border-l lg:border-t-0">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="guest_count">Jumlah Tamu</Label>
              <Input id="guest_count" type="number" min={1} value={guestCount} onChange={(e) => setGuestCount(e.target.value)} />
            </div>
            <h2 className="text-sm font-semibold">Pesanan Awal</h2>
            {pending.length === 0 ? (
              <p className="text-sm text-muted-foreground">Pilih menu untuk buka meja ini.</p>
            ) : (
              <div className="flex flex-1 flex-col gap-2 overflow-y-auto overscroll-contain">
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
            <div className="flex items-center justify-between border-t border-border pt-3 text-sm font-semibold">
              <span>Subtotal</span>
              <span>{formatCurrency(cartSubtotal(pending))}</span>
            </div>
            <Button size="lg" disabled={pending.length === 0 || submitting} onClick={handleOpenBill}>
              {submitting ? "Membuka..." : "Buka Meja"}
            </Button>
          </aside>
        </div>
      ) : (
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
        />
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
              router.replace("/tables");
            }}
          />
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
    </Page>
  );
}
