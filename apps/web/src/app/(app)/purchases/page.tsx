"use client";

import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PackagePlus, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";
import { apiClient, ApiError } from "@/lib/api-client";
import { getUser } from "@/lib/auth";
import { formatCurrency } from "@/lib/format";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import type { ItemDetail, ItemVariant, Outlet, PurchaseOrder, PurchaseOrderStatus, Supplier } from "@/lib/types";
import { multiplyMoney, subtractMoney } from "@/lib/money";

const MANAGEMENT_ROLES = ["owner", "admin", "manager"];
const STATUS_LABEL: Record<PurchaseOrderStatus, string> = { draft: "Draf", ordered: "Dipesan", partially_received: "Diterima sebagian", received: "Diterima", cancelled: "Dibatalkan" };

export default function PurchasesPage() {
  const router = useRouter();
  const activeOutlet = useActiveOutlet();
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState("orders");
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [items, setItems] = useState<ItemDetail[]>([]);
  const [variants, setVariants] = useState<ItemVariant[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [supplierModal, setSupplierModal] = useState(false);
  const [poModal, setPoModal] = useState(false);
  const [supplierName, setSupplierName] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [supplierEmail, setSupplierEmail] = useState("");
  const [outletId, setOutletId] = useState(activeOutlet?.id ?? "");
  const [supplierId, setSupplierId] = useState("");
  const [poItemId, setPoItemId] = useState("");
  const [poVariantId, setPoVariantId] = useState("");
  const [poQuantity, setPoQuantity] = useState("1");
  const [unitCost, setUnitCost] = useState("");
  const [poLines, setPoLines] = useState<Array<{ item_id: string; variant_id?: string; quantity_ordered: number; unit_cost: number; label: string }>>([]);
  const [receiveModal, setReceiveModal] = useState<PurchaseOrder | null>(null);
  const [receiveQuantities, setReceiveQuantities] = useState<Record<string, string>>({});

  useEffect(() => {
    const user = getUser();
    if (!user || !MANAGEMENT_ROLES.includes(user.role)) {
      router.replace("/transactions");
      return;
    }
    setReady(true);
  }, [router]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [supplierList, orderList, outletList, itemList] = await Promise.all([
        apiClient.get<Supplier[]>("/procurement/suppliers"),
        apiClient.get<PurchaseOrder[]>("/procurement/purchase-orders"),
        apiClient.get<Outlet[]>("/tenant/outlets"),
        apiClient.get<ItemDetail[]>("/catalog/items"),
      ]);
      setSuppliers(supplierList);
      setOrders(orderList);
      setOutlets(outletList.filter((outlet) => outlet.is_active));
      setItems(itemList.filter((item) => item.track_stock));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat data pembelian.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  useEffect(() => setOutletId(activeOutlet?.id ?? ""), [activeOutlet?.id]);

  useEffect(() => {
    if (!poItemId) {
      setVariants([]);
      setPoVariantId("");
      return;
    }
    let active = true;
    apiClient.get<ItemVariant[]>(`/catalog/items/${poItemId}/variants`).then((result) => {
      if (active) setVariants(result.filter((variant) => variant.is_active));
    }).catch(() => { if (active) setVariants([]); });
    return () => { active = false; };
  }, [poItemId]);

  async function saveSupplier() {
    if (!supplierName.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await apiClient.post("/procurement/suppliers", { name: supplierName.trim(), phone: supplierPhone || undefined, email: supplierEmail || undefined });
      setSupplierModal(false);
      setSupplierName(""); setSupplierPhone(""); setSupplierEmail("");
      toast.success("Supplier ditambahkan.");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan supplier.");
    } finally { setSaving(false); }
  }

  function addPoLine() {
    const item = items.find((candidate) => candidate.id === poItemId);
    const variant = variants.find((candidate) => candidate.id === poVariantId);
    if (!item || Number(poQuantity) <= 0 || Number(unitCost) <= 0) return setError("Pilih item, lalu isi jumlah dan HPP lebih dari nol.");
    const key = `${item.id}:${variant?.id ?? ""}`;
    if (poLines.some((line) => `${line.item_id}:${line.variant_id ?? ""}` === key)) return setError("Item/varian sudah ada di PO ini.");
    setPoLines((current) => [...current, { item_id: item.id, variant_id: variant?.id, quantity_ordered: Number(poQuantity), unit_cost: Number(unitCost), label: `${item.name}${variant ? ` · ${variant.name}` : ""}` }]);
    setPoItemId(""); setPoVariantId(""); setPoQuantity("1"); setUnitCost("");
  }

  async function createOrder() {
    if (!outletId || poLines.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      await apiClient.post("/procurement/purchase-orders", { outlet_id: outletId, supplier_id: supplierId || undefined, items: poLines.map(({ item_id, variant_id, quantity_ordered, unit_cost }) => ({ item_id, variant_id, quantity_ordered, unit_cost })) });
      setPoModal(false); setPoLines([]); setSupplierId("");
      toast.success("Draf purchase order dibuat.");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal membuat purchase order.");
    } finally { setSaving(false); }
  }

  async function mutateOrder(order: PurchaseOrder, action: "order" | "cancel") {
    setError(null);
    try {
      await apiClient.post(`/procurement/purchase-orders/${order.id}/${action}`);
      toast.success(action === "order" ? "PO ditandai sudah dipesan." : "PO dibatalkan.");
      await load();
    } catch (err) { setError(err instanceof ApiError ? err.message : "Gagal memperbarui PO."); }
  }

  function openReceive(order: PurchaseOrder) {
    setReceiveQuantities(Object.fromEntries(order.items.map((line) => [line.id, String(Math.max(0, subtractMoney(line.quantity_ordered, line.quantity_received)))])));
    setError(null);
    setReceiveModal(order);
  }

  async function receiveOrder() {
    if (!receiveModal) return;
    const receivedLines = receiveModal.items.map((line) => ({ id: line.id, quantity: Number(receiveQuantities[line.id] ?? 0) })).filter((line) => line.quantity > 0);
    if (receivedLines.length === 0) return setError("Masukkan jumlah barang yang diterima.");
    setSaving(true);
    setError(null);
    try {
      await apiClient.post(`/procurement/purchase-orders/${receiveModal.id}/receive`, { items: receivedLines });
      setReceiveModal(null);
      toast.success("Penerimaan barang dicatat; stok dan HPP diperbarui.");
      await load();
    } catch (err) { setError(err instanceof ApiError ? err.message : "Gagal mencatat penerimaan barang."); }
    finally { setSaving(false); }
  }

  if (!ready) return null;

  return (
    <Page width="wide">
      <PageHeader title="Pembelian" description="Supplier dan purchase order untuk restock stok outlet." action={tab === "orders" ? <Button onClick={() => { setError(null); setPoModal(true); }}><Plus className="h-4 w-4" /> PO Baru</Button> : <Button onClick={() => { setError(null); setSupplierModal(true); }}><Plus className="h-4 w-4" /> Supplier Baru</Button>} />
      <Tabs items={[{ value: "orders", label: "Purchase Order" }, { value: "suppliers", label: "Supplier" }]} value={tab} onChange={setTab} />
      {error && !supplierModal && !poModal && !receiveModal && <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      {loading ? <SkeletonRegion label="Memuat pembelian"><SkeletonRows rows={5} className="rounded-lg border border-border bg-card" /></SkeletonRegion> : tab === "suppliers" ? (
        suppliers.length === 0 ? <EmptyState icon={PackagePlus} title="Belum ada supplier" description="Tambahkan supplier untuk mengaitkan pembelian." action={<Button size="sm" onClick={() => { setError(null); setSupplierModal(true); }}><Plus className="h-4 w-4" /> Supplier Baru</Button>} /> :
          <Card><CardContent className="divide-y divide-border p-0">{suppliers.map((supplier) => <div key={supplier.id} className="flex items-center justify-between gap-3 px-4 py-3"><div><p className="text-sm font-medium">{supplier.name}</p><p className="text-xs text-muted-foreground">{[supplier.contact_person, supplier.phone, supplier.email].filter(Boolean).join(" · ") || "Belum ada kontak"}</p></div></div>)}</CardContent></Card>
      ) : orders.length === 0 ? <EmptyState icon={PackagePlus} title="Belum ada purchase order" description="Buat PO untuk mencatat pesanan barang ke supplier." action={<Button size="sm" onClick={() => { setError(null); setPoModal(true); }}><Plus className="h-4 w-4" /> PO Baru</Button>} /> : (
        <div className="flex flex-col gap-3">{orders.map((order) => <Card key={order.id}><CardContent className="flex flex-col gap-3 p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{order.po_number}</p><p className="text-sm text-muted-foreground">{order.outlet.name}{order.supplier ? ` · ${order.supplier.name}` : ""}</p></div><Badge variant={order.status === "received" ? "success" : order.status === "cancelled" ? "muted" : order.status === "partially_received" ? "info" : "warning"}>{STATUS_LABEL[order.status]}</Badge></div><ul className="divide-y divide-border rounded-md border border-border">{order.items.map((line) => <li key={line.id} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-sm"><span>{line.item.name}{line.variant ? ` · ${line.variant.name}` : ""} · {line.quantity_received}/{line.quantity_ordered} {line.item.unit?.symbol ?? "unit"}</span><span className="tabular-nums">{formatCurrency(line.unit_cost)} / unit</span></li>)}</ul><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold">Total {formatCurrency(order.total_amount)}</span><div className="flex gap-2">{(order.status === "draft" || order.status === "ordered") && <Button size="sm" variant="outline" onClick={() => void mutateOrder(order, "cancel")}>Batalkan</Button>}{order.status === "draft" && <Button size="sm" onClick={() => void mutateOrder(order, "order")}>Tandai dipesan</Button>}{(order.status === "ordered" || order.status === "partially_received") && <Button size="sm" onClick={() => openReceive(order)}>Catat penerimaan</Button>}</div></div></CardContent></Card>)}</div>
      )}

      <Modal open={supplierModal} onClose={() => setSupplierModal(false)} title="Supplier baru"><form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void saveSupplier(); }}><div className="flex flex-col gap-1.5"><Label htmlFor="supplier-name">Nama supplier</Label><Input id="supplier-name" value={supplierName} onChange={(event) => setSupplierName(event.target.value)} /></div><div className="flex flex-col gap-1.5"><Label htmlFor="supplier-phone">Telepon</Label><Input id="supplier-phone" value={supplierPhone} onChange={(event) => setSupplierPhone(event.target.value)} /></div><div className="flex flex-col gap-1.5"><Label htmlFor="supplier-email">Email</Label><Input id="supplier-email" type="email" value={supplierEmail} onChange={(event) => setSupplierEmail(event.target.value)} /></div>{error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setSupplierModal(false)}>Batal</Button><Button type="submit" disabled={saving || !supplierName.trim()}>{saving ? "Menyimpan..." : "Simpan"}</Button></div></form></Modal>

      <Modal open={poModal} onClose={() => setPoModal(false)} title="Purchase order baru"><div className="flex flex-col gap-4"><div className="grid gap-3 sm:grid-cols-2"><div className="flex flex-col gap-1.5"><Label htmlFor="po-outlet">Outlet</Label><Select id="po-outlet" value={outletId} onChange={(event) => setOutletId(event.target.value)}><option value="">Pilih outlet</option>{outlets.map((outlet) => <option key={outlet.id} value={outlet.id}>{outlet.name}</option>)}</Select></div><div className="flex flex-col gap-1.5"><Label htmlFor="po-supplier">Supplier (opsional)</Label><Select id="po-supplier" value={supplierId} onChange={(event) => setSupplierId(event.target.value)}><option value="">Tanpa supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</Select></div></div><div className="grid gap-3 sm:grid-cols-[1fr_1fr_7rem_8rem_auto] sm:items-end"><div className="flex flex-col gap-1.5"><Label htmlFor="po-item">Item</Label><Select id="po-item" value={poItemId} onChange={(event) => setPoItemId(event.target.value)}><option value="">Pilih item</option>{items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></div><div className="flex flex-col gap-1.5"><Label htmlFor="po-variant">Varian</Label><Select id="po-variant" value={poVariantId} onChange={(event) => setPoVariantId(event.target.value)} disabled={!variants.length}><option value="">Tanpa varian</option>{variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name}</option>)}</Select></div><div className="flex flex-col gap-1.5"><Label htmlFor="po-qty">Jumlah</Label><Input id="po-qty" type="number" min="0.001" step="any" value={poQuantity} onChange={(event) => setPoQuantity(event.target.value)} /></div><div className="flex flex-col gap-1.5"><Label htmlFor="po-cost">HPP/unit (Rp)</Label><Input id="po-cost" inputMode="numeric" value={unitCost} onChange={(event) => setUnitCost(event.target.value)} /></div><Button type="button" variant="outline" onClick={addPoLine}>Tambah</Button></div>{poLines.length > 0 && <ul className="divide-y divide-border rounded-lg border border-border">{poLines.map((line) => <li key={`${line.item_id}:${line.variant_id ?? ""}`} className="flex justify-between gap-3 px-3 py-2 text-sm"><span>{line.label} × {line.quantity_ordered}</span><span>{formatCurrency(multiplyMoney(line.unit_cost, line.quantity_ordered))}</span></li>)}</ul>}{error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setPoModal(false)}>Batal</Button><Button disabled={saving || !outletId || poLines.length === 0} onClick={() => void createOrder()}>{saving ? "Menyimpan..." : "Simpan draf"}</Button></div></div></Modal>

      <Modal open={receiveModal !== null} onClose={() => setReceiveModal(null)} title={`Penerimaan ${receiveModal?.po_number ?? "PO"}`}><div className="flex flex-col gap-3">{receiveModal?.items.map((line) => <div key={line.id} className="grid grid-cols-[1fr_8rem] items-center gap-3"><Label htmlFor={`receive-${line.id}`}>{line.item.name}{line.variant ? ` · ${line.variant.name}` : ""}<span className="block text-xs text-muted-foreground">Sisa {subtractMoney(line.quantity_ordered, line.quantity_received)} {line.item.unit?.symbol ?? "unit"}</span></Label><Input id={`receive-${line.id}`} type="number" min="0" max={subtractMoney(line.quantity_ordered, line.quantity_received)} step="any" value={receiveQuantities[line.id] ?? "0"} onChange={(event) => setReceiveQuantities((current) => ({ ...current, [line.id]: event.target.value }))} /></div>)}{error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setReceiveModal(null)}>Batal</Button><Button disabled={saving} onClick={() => void receiveOrder()}>{saving ? "Menyimpan..." : "Catat penerimaan"}</Button></div></div></Modal>
    </Page>
  );
}
