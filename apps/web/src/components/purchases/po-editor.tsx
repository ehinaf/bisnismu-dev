"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, PackagePlus, Trash2 } from "lucide-react";
import { ItemPicker } from "@/components/purchases/item-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LeaveGuard } from "@/components/ui/leave-guard";
import { MoneyInput } from "@/components/ui/money-input";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { SkeletonCard } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { localIsoDate } from "@/lib/dates";
import { formatCurrency } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { addMoney, decimal, multiplyMoney, roundRupiah } from "@/lib/money";
import {
  costDiffPercent,
  draftKey,
  lastCost,
  lineName,
  needsRestock,
  restockQuantity,
  rowLabel,
  shortDate,
  type DraftLine,
} from "@/lib/purchases";
import { formatQuantity, parseQuantity, quantityToInput } from "@/lib/stock";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type {
  InventoryRow,
  ItemDetail,
  ItemVariant,
  Outlet,
  PurchaseLastCost,
  PurchaseOrder,
  PurchaseOrderDetail,
  Supplier,
} from "@/lib/types";

const TEXTAREA_CLASS =
  "min-h-[4.5rem] w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
/** Selisih harga (%) terhadap HPP katalog yang perlu ditandai. */
const PRICE_WARN_PERCENT = 20;
const DUE_PRESETS = [7, 14, 30];

const lineQuantity = (line: DraftLine) => parseQuantity(line.quantity) || 0;
const lineValid = (line: DraftLine) => parseQuantity(line.quantity) > 0 && line.unit_cost > 0;
const qtyInputId = (key: string) => `po-qty-${key.replace(/[^a-z0-9]/gi, "")}`;

function daysFromToday(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return localIsoDate(d);
}

interface FormState {
  outletId: string;
  supplierId: string;
  dueDate: string;
  notes: string;
  lines: DraftLine[];
}

const snapshot = (f: FormState) =>
  JSON.stringify({ ...f, lines: f.lines.map((l) => [draftKey(l), l.quantity.trim(), l.unit_cost]) });

/** Formulir PO baru / ubah draf — halaman penuh. */
export function PurchaseOrderEditor({ orderId }: { orderId?: string }) {
  const ready = useManagementGuard();
  const router = useRouter();
  const params = useSearchParams();
  const activeOutlet = useActiveOutlet();
  const pickerRef = useRef<HTMLInputElement>(null);

  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [items, setItems] = useState<ItemDetail[]>([]);
  const [costs, setCosts] = useState<PurchaseLastCost[]>([]);
  const [variants, setVariants] = useState<Record<string, ItemVariant[]>>({});
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState<FormState>({ outletId: "", supplierId: "", dueDate: "", notes: "", lines: [] });
  const [initial, setInitial] = useState<string | null>(null);
  const [orderNumber, setOrderNumber] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const restockHandled = useRef(false);

  const tracked = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const ensureVariants = useCallback(
    async (itemIds: string[]) => {
      const missing = [...new Set(itemIds)].filter((id) => !(id in variants));
      if (missing.length === 0) return variants;
      const fetched = await Promise.all(
        missing.map((id) => apiClient.get<ItemVariant[]>(`/catalog/items/${id}/variants`).catch(() => [])),
      );
      const next = { ...variants };
      missing.forEach((id, i) => (next[id] = fetched[i]));
      setVariants(next);
      return next;
    },
    [variants],
  );

  const catalogCost = useCallback(
    (itemId: string, variantId: string | undefined, cache = variants) => {
      const item = tracked.get(itemId);
      if (!item) return 0;
      const variant = variantId ? cache[itemId]?.find((v) => v.id === variantId) : undefined;
      return Math.max(0, roundRupiah(decimal(item.cost_price).plus(variant?.cost_adjustment ?? 0)));
    },
    [tracked, variants],
  );

  // ---- muat data awal
  useEffect(() => {
    if (!ready) return;
    void (async () => {
      try {
        const [supplierList, outletList, itemList, costList, detail] = await Promise.all([
          apiClient.get<Supplier[]>("/procurement/suppliers"),
          apiClient.get<Outlet[]>("/tenant/outlets"),
          apiClient.get<ItemDetail[]>("/catalog/items"),
          apiClient.get<PurchaseLastCost[]>("/procurement/last-costs"),
          orderId ? apiClient.get<PurchaseOrderDetail>(`/procurement/purchase-orders/${orderId}`) : null,
        ]);
        if (detail && detail.status !== "draft") {
          toast.info(`${detail.po_number} sudah dipesan — hanya draf yang bisa diubah.`);
          router.replace(`/purchases/${detail.id}`);
          return;
        }
        const activeOutlets = outletList.filter((o) => o.is_active);
        setSuppliers(supplierList);
        setOutlets(activeOutlets);
        setItems(itemList.filter((i) => i.track_stock));
        setCosts(costList);

        const supplierParam = params.get("supplier");
        const start: FormState = detail
          ? {
              outletId: detail.outlet.id,
              supplierId: detail.supplier?.id ?? "",
              dueDate: detail.due_date?.slice(0, 10) ?? "",
              notes: detail.notes ?? "",
              lines: detail.items.map((line) => ({
                item_id: line.item_id,
                variant_id: line.variant_id ?? undefined,
                label: lineName(line),
                quantity: quantityToInput(line.quantity_ordered),
                unit_cost: Number(line.unit_cost),
              })),
            }
          : {
              outletId:
                activeOutlets.find((o) => o.id === activeOutlet?.id)?.id ??
                (activeOutlets.length === 1 ? activeOutlets[0].id : ""),
              supplierId: supplierList.some((s) => s.id === supplierParam) ? (supplierParam ?? "") : "",
              dueDate: "",
              notes: "",
              lines: [],
            };
        if (detail) setOrderNumber(detail.po_number);
        setForm(start);
        setInitial(snapshot(start));
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Gagal memuat data pembelian.");
      } finally {
        setLoading(false);
      }
    })();
    // Hanya sekali saat halaman dibuka.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, orderId]);

  // Outlet aktif bisa baru terbaca setelah data awal dimuat: isi outlet tujuan
  // PO baru selama belum diubah, tanpa membuatnya dianggap "belum disimpan".
  useEffect(() => {
    if (orderId || loading || form.outletId || !activeOutlet) return;
    if (!outlets.some((o) => o.id === activeOutlet.id)) return;
    const next = { ...form, outletId: activeOutlet.id };
    if (initial === snapshot(form)) setInitial(snapshot(next));
    setForm(next);
  }, [orderId, loading, form, activeOutlet, outlets, initial]);

  // HPP varian untuk baris yang sudah ada (draf lama).
  useEffect(() => {
    const ids = form.lines.filter((l) => l.variant_id).map((l) => l.item_id);
    if (ids.some((id) => !(id in variants))) void ensureVariants(ids);
  }, [form.lines, variants, ensureVariants]);

  // ---- stok di outlet tujuan
  useEffect(() => {
    if (!form.outletId || items.length === 0) {
      setRows([]);
      return;
    }
    let active = true;
    setRowsLoading(true);
    apiClient
      .get<InventoryRow[]>(`/inventory?outlet_id=${form.outletId}`)
      .then((result) => active && setRows(result.filter((r) => tracked.has(r.item_id))))
      .catch(() => active && setRows([]))
      .finally(() => active && setRowsLoading(false));
    return () => {
      active = false;
    };
  }, [form.outletId, items.length, tracked]);

  // ---- usulan restok dari halaman Stok (?restock=id,id) atau kekurangan bahan
  // pesanan (?needs=id~jumlah,id~jumlah — jumlah sesuai kekurangan, bukan usulan restok)
  useEffect(() => {
    const restockIds = params.get("restock");
    const needs = params.get("needs");
    if ((!restockIds && !needs) || orderId || restockHandled.current || rowsLoading || rows.length === 0) return;
    restockHandled.current = true;
    const quantities = new Map(
      (needs ?? "").split(",").flatMap((part) => {
        const [id, qty] = part.split("~");
        return id && Number(qty) > 0 ? [[id, Number(qty)] as const] : [];
      }),
    );
    const wanted = new Set(restockIds ? restockIds.split(",") : quantities.keys());
    const picked = rows.filter((r) => wanted.has(r.id));
    router.replace("/purchases/new", { scroll: false });
    if (picked.length === 0) {
      toast.error("Barang terpilih tidak ditemukan di outlet ini.");
      return;
    }
    void addRows(picked, true, quantities);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, rowsLoading]);

  const rowByKey = useMemo(
    () => new Map(rows.map((r) => [draftKey({ item_id: r.item_id, variant_id: r.variant_id ?? undefined }), r])),
    [rows],
  );
  const addedKeys = useMemo(() => new Set(form.lines.map(draftKey)), [form.lines]);
  const restockCandidates = rows.filter((r) => needsRestock(r) && !addedKeys.has(draftKey({ item_id: r.item_id, variant_id: r.variant_id ?? undefined })));

  function focusQty(key: string) {
    requestAnimationFrame(() => {
      const input = document.getElementById(qtyInputId(key)) as HTMLInputElement | null;
      input?.focus();
      input?.select();
    });
  }

  async function addRows(picked: InventoryRow[], restock = false, quantities?: ReadonlyMap<string, number>) {
    const cache = await ensureVariants(picked.filter((r) => r.variant_id).map((r) => r.item_id));
    let lastKey = "";
    setForm((f) => {
      const keys = new Set(f.lines.map(draftKey));
      const fresh = picked.flatMap((row): DraftLine[] => {
        const key = { item_id: row.item_id, variant_id: row.variant_id ?? undefined };
        if (keys.has(draftKey(key))) return [];
        const catalog = catalogCost(row.item_id, key.variant_id, cache);
        const last = lastCost(costs, key, f.supplierId || null);
        lastKey = draftKey(key);
        return [
          {
            ...key,
            label: rowLabel(row),
            quantity: quantities?.has(row.id)
              ? quantityToInput(quantities.get(row.id)!)
              : restock || needsRestock(row)
                ? quantityToInput(restockQuantity(row))
                : "1",
            unit_cost: last?.cost ?? catalog,
            catalog_cost: catalog,
          },
        ];
      });
      return { ...f, lines: [...f.lines, ...fresh] };
    });
    if (picked.length === 1 && lastKey) focusQty(lastKey);
    else if (picked.length > 1) toast.success(`${picked.length} barang ditambahkan dengan jumlah usulan restok.`);
  }

  function pick(row: InventoryRow) {
    const key = draftKey({ item_id: row.item_id, variant_id: row.variant_id ?? undefined });
    if (addedKeys.has(key)) {
      toast.info(`${rowLabel(row)} sudah ada di PO — ubah jumlahnya di daftar.`);
      focusQty(key);
      return;
    }
    void addRows([row]);
  }

  function updateLine(key: string, patch: Partial<DraftLine>) {
    setFormError(null);
    setForm((f) => ({ ...f, lines: f.lines.map((l) => (draftKey(l) === key ? { ...l, ...patch } : l)) }));
  }

  function removeLine(key: string) {
    setForm((f) => ({ ...f, lines: f.lines.filter((l) => draftKey(l) !== key) }));
    pickerRef.current?.focus();
  }

  const total = addMoney(...form.lines.map((l) => multiplyMoney(l.unit_cost, lineQuantity(l))));
  const dirty = initial !== null && !saved && snapshot(form) !== initial;
  const supplier = suppliers.find((s) => s.id === form.supplierId);
  const outlet = outlets.find((o) => o.id === form.outletId);

  async function save() {
    setShowErrors(true);
    setFormError(null);
    if (!form.outletId) return setFormError("Pilih outlet tujuan.");
    if (form.lines.length === 0) return setFormError("Tambahkan minimal satu barang.");
    const broken = form.lines.find((l) => !lineValid(l));
    if (broken) {
      focusQty(draftKey(broken));
      return setFormError(`Isi jumlah (lebih dari 0) dan harga beli untuk ${broken.label}.`);
    }
    const editing = !!orderId;
    const body = {
      outlet_id: form.outletId,
      supplier_id: form.supplierId || (editing ? null : undefined),
      due_date: form.dueDate || (editing ? null : undefined),
      notes: form.notes.trim() || (editing ? null : undefined),
      items: form.lines.map((line) => ({
        item_id: line.item_id,
        variant_id: line.variant_id,
        quantity_ordered: parseQuantity(line.quantity),
        unit_cost: line.unit_cost,
      })),
    };
    setSaving(true);
    try {
      const result = editing
        ? await apiClient.patch<PurchaseOrder>(`/procurement/purchase-orders/${orderId}`, body)
        : await apiClient.post<PurchaseOrder>("/procurement/purchase-orders", body);
      setSaved(true);
      toast.success(editing ? `${result.po_number} diperbarui.` : `Draf ${result.po_number} dibuat.`);
      router.push(`/purchases/${result.id}`);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Gagal menyimpan purchase order.");
      setSaving(false);
    }
  }

  if (!ready) return null;
  const backHref = orderId ? `/purchases/${orderId}` : "/purchases";
  const title = orderId ? `Ubah ${orderNumber ?? "draf PO"}` : "Purchase order baru";

  if (loading) {
    return (
      <Page width="full">
        <PageHeader title={title} backHref={backHref} backLabel={orderId ? "Detail PO" : "Pembelian"} />
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <SkeletonCard rows={6} />
          <SkeletonCard rows={4} />
        </div>
      </Page>
    );
  }

  if (error) {
    return (
      <Page width="full">
        <PageHeader title={title} backHref={backHref} backLabel={orderId ? "Detail PO" : "Pembelian"} />
        <ErrorBanner message={error} onRetry={() => window.location.reload()} />
      </Page>
    );
  }

  return (
    <Page width="full">
      <PageHeader
        title={title}
        description="Disimpan sebagai draf — kirim ke supplier dan tandai dipesan dari halaman detail"
        backHref={backHref}
        backLabel={orderId ? "Detail PO" : "Pembelian"}
      />

      <form
        noValidate
        className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) void save();
        }}
      >
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="po-who" className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <h2 id="po-who" className="text-base font-semibold">
              Supplier & tujuan
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="po-supplier">Supplier</Label>
                <Select
                  id="po-supplier"
                  value={form.supplierId}
                  onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
                >
                  <option value="">Tanpa supplier</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
                <p className="text-xs text-muted-foreground">
                  {supplier
                    ? supplier.phone
                      ? `PO bisa dikirim lewat WhatsApp ke ${supplier.phone}.`
                      : "Supplier ini belum punya nomor telepon — PO tidak bisa dikirim lewat WhatsApp."
                    : "Boleh dikosongkan untuk belanja ke pasar/toko tanpa supplier tetap."}
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="po-outlet">Outlet tujuan</Label>
                <Select
                  id="po-outlet"
                  value={form.outletId}
                  onChange={(e) => setForm({ ...form, outletId: e.target.value })}
                >
                  <option value="">Pilih outlet</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </Select>
                <p className="text-xs text-muted-foreground">Stok bertambah di outlet ini saat barang diterima.</p>
              </div>
            </div>
          </section>

          <section aria-labelledby="po-items" className="rounded-2xl border border-border bg-card">
            <div className="flex flex-col gap-3 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="po-items" className="text-base font-semibold">
                  Barang{" "}
                  {form.lines.length > 0 && (
                    <span className="font-normal text-muted-foreground">({form.lines.length})</span>
                  )}
                </h2>
                {restockCandidates.length > 0 && (
                  <Button type="button" size="sm" variant="outline" onClick={() => void addRows(restockCandidates, true)}>
                    <PackagePlus className="h-4 w-4" /> Tambah yang perlu restok ({restockCandidates.length})
                  </Button>
                )}
              </div>
              <ItemPicker ref={pickerRef} rows={rows} added={addedKeys} disabled={!form.outletId} onPick={pick} />
            </div>

            {form.lines.length === 0 ? (
              <div className="border-t border-border px-4 py-10 text-center text-sm text-muted-foreground">
                Belum ada barang. Cari di atas, atau tambahkan semua barang yang stoknya di bawah batas minimum.
              </div>
            ) : (
              <>
                <div
                  aria-hidden
                  className="hidden grid-cols-[minmax(0,1fr)_7.5rem_9rem_8rem_2.5rem] gap-3 border-t border-border bg-muted/40 px-5 py-2 text-xs font-medium text-muted-foreground md:grid"
                >
                  <span>Barang</span>
                  <span className="text-right">Jumlah</span>
                  <span className="text-right">Harga beli / unit</span>
                  <span className="text-right">Subtotal</span>
                  <span />
                </div>
                <ul aria-label="Barang di PO" className="divide-y divide-border border-t border-border">
                  {form.lines.map((line) => {
                    const key = draftKey(line);
                    const row = rowByKey.get(key);
                    const unit = row?.unit_symbol ?? "";
                    const qtyBad = showErrors && !(parseQuantity(line.quantity) > 0);
                    const costBad = showErrors && line.unit_cost <= 0;
                    const catalog = line.catalog_cost ?? catalogCost(line.item_id, line.variant_id);
                    const diff = costDiffPercent(line.unit_cost, catalog);
                    const last = lastCost(costs, line, form.supplierId || null);
                    return (
                      <li
                        key={key}
                        className="grid grid-cols-[minmax(0,1fr)_2.5rem] gap-x-3 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_7.5rem_9rem_8rem_2.5rem] md:items-start md:px-5"
                      >
                        <div className="min-w-0 md:pt-2">
                          <p className="truncate text-sm font-medium">{line.label}</p>
                          <p className="text-xs text-muted-foreground">
                            {row ? (
                              <>
                                Stok {formatQuantity(row.quantity_on_hand)} {unit}
                                {Number(row.reorder_level) > 0 && ` · min ${formatQuantity(row.reorder_level)}`}
                                {needsRestock(row) && <span className="text-warning"> · perlu restok</span>}
                              </>
                            ) : (
                              "Belum ada stok di outlet ini"
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Hapus ${line.label}`}
                          onClick={() => removeLine(key)}
                          className="col-start-2 row-start-1 flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive md:col-start-5"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>

                        <div className="col-span-2 grid grid-cols-2 gap-3 md:col-span-3 md:col-start-2 md:row-start-1 md:grid-cols-[7.5rem_9rem_8rem]">
                          <div className="flex flex-col gap-1">
                            <Label htmlFor={qtyInputId(key)} className="text-xs text-muted-foreground md:sr-only">
                              Jumlah{unit && ` (${unit})`}
                            </Label>
                            <div className="relative">
                              <Input
                                id={qtyInputId(key)}
                                inputMode="decimal"
                                value={line.quantity}
                                aria-invalid={qtyBad}
                                onChange={(e) => updateLine(key, { quantity: e.target.value })}
                                className={cn("text-right tabular-nums", unit && "pr-11", qtyBad && "border-destructive")}
                              />
                              {unit && (
                                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                                  {unit}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-col gap-1">
                            <Label htmlFor={`${qtyInputId(key)}-cost`} className="text-xs text-muted-foreground md:sr-only">
                              Harga beli / unit
                            </Label>
                            <MoneyInput
                              id={`${qtyInputId(key)}-cost`}
                              placeholder="0"
                              value={line.unit_cost}
                              aria-invalid={costBad}
                              onValueChange={(unit_cost) => updateLine(key, { unit_cost })}
                              className={cn("text-right tabular-nums", costBad && "border-destructive")}
                            />
                          </div>
                          <p className="col-span-2 flex items-center justify-between text-sm font-semibold tabular-nums md:col-span-1 md:block md:pt-2 md:text-right">
                            <span className="font-normal text-muted-foreground md:hidden">Subtotal</span>
                            {formatCurrency(multiplyMoney(line.unit_cost, lineQuantity(line)))}
                          </p>
                        </div>

                        {(last || (diff !== null && Math.abs(diff) >= PRICE_WARN_PERCENT)) && (
                          <div className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground md:col-span-4">
                            {diff !== null && Math.abs(diff) >= PRICE_WARN_PERCENT && (
                              <span className="inline-flex items-center gap-1 text-warning">
                                <AlertTriangle aria-hidden className="h-3.5 w-3.5" />
                                {diff > 0 ? `${diff}% lebih mahal` : `${-diff}% lebih murah`} dari HPP katalog (
                                {formatCurrency(catalog)})
                              </span>
                            )}
                            {last && (
                              <span>
                                Terakhir {formatCurrency(last.cost)}
                                {last.supplier ? ` dari ${last.supplier}` : ""} · {shortDate(last.date)}
                                {last.cost !== line.unit_cost && (
                                  <>
                                    {" · "}
                                    <button
                                      type="button"
                                      onClick={() => updateLine(key, { unit_cost: last.cost })}
                                      className="font-medium text-primary hover:underline"
                                    >
                                      Pakai harga ini
                                    </button>
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-4 xl:sticky xl:top-4">
          <section aria-labelledby="po-pay" className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <h2 id="po-pay" className="text-base font-semibold">
              Pembayaran & catatan
            </h2>
            <div className="mt-4 flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="po-due">Jatuh tempo bayar (opsional)</Label>
                <Input
                  id="po-due"
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                />
                <div className="flex flex-wrap gap-1.5">
                  {DUE_PRESETS.map((days) => {
                    const value = daysFromToday(days);
                    return (
                      <button
                        key={days}
                        type="button"
                        aria-pressed={form.dueDate === value}
                        onClick={() => setForm({ ...form, dueDate: value })}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                          form.dueDate === value
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:text-foreground",
                        )}
                      >
                        Tempo {days} hari
                      </button>
                    );
                  })}
                  {form.dueDate && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, dueDate: "" })}
                      className="rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Isi bila supplier memberi tempo. PO yang lewat jatuh tempo dan belum lunas ditandai di daftar.
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="po-notes">Catatan untuk supplier</Label>
                <textarea
                  id="po-notes"
                  maxLength={500}
                  placeholder="mis. Kirim sebelum jam 10, merek yang sama seperti biasa"
                  className={TEXTAREA_CLASS}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">Ikut di pesan WhatsApp dan cetakan PO.</p>
              </div>
            </div>
          </section>

          <section
            aria-label="Ringkasan PO"
            className="sticky bottom-3 z-10 flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-lg sm:p-5 xl:static xl:shadow-none"
          >
            <dl className="hidden flex-col gap-1.5 text-sm xl:flex">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Supplier</dt>
                <dd className="truncate text-right">{supplier?.name ?? "Tanpa supplier"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Outlet</dt>
                <dd className="truncate text-right">{outlet?.name ?? "—"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Barang</dt>
                <dd className="tabular-nums">{form.lines.length}</dd>
              </div>
            </dl>
            <div className="flex items-baseline justify-between gap-3 xl:border-t xl:border-border xl:pt-3">
              <span className="text-sm text-muted-foreground">Perkiraan total</span>
              <span className="text-xl font-semibold tabular-nums">{formatCurrency(total)}</span>
            </div>
            {formError && (
              <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {formError}
              </p>
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => router.push(backHref)}>
                Batal
              </Button>
              <Button type="submit" className="flex-1" disabled={saving}>
                {saving ? "Menyimpan..." : orderId ? "Simpan perubahan" : "Simpan draf"}
              </Button>
            </div>
            {dirty && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Badge variant="warning">Belum disimpan</Badge>
                Tagihan final mengikuti harga di nota saat barang diterima.
              </p>
            )}
          </section>
        </aside>
      </form>

      {outlets.length === 0 && (
        <EmptyState
          icon={PackagePlus}
          title="Belum ada outlet aktif"
          description="Aktifkan outlet di Pengaturan sebelum membuat purchase order."
        />
      )}

      <LeaveGuard
        when={dirty}
        title="Tinggalkan PO ini?"
        description="Perubahan purchase order belum disimpan dan akan hilang."
      />
    </Page>
  );
}
