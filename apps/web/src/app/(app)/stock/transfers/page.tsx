"use client";

import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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
import type { ItemDetail, ItemVariant, Outlet, OutletItemPrice, StockOpname, StockTransfer, StockTransferStatus } from "@/lib/types";
import { subtractMoney } from "@/lib/money";

const MANAGEMENT_ROLES = ["owner", "admin", "manager"];
const STATUS_LABEL: Record<StockTransferStatus, string> = { draft: "Draf", sent: "Dikirim", received: "Diterima", cancelled: "Dibatalkan" };

export default function StockTransfersPage() {
  const router = useRouter();
  const activeOutlet = useActiveOutlet();
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState("transfers");
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [items, setItems] = useState<ItemDetail[]>([]);
  const [priceOptions, setPriceOptions] = useState<Array<{ item: ItemDetail; variant: ItemVariant }>>([]);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [opnames, setOpnames] = useState<StockOpname[]>([]);
  const [prices, setPrices] = useState<OutletItemPrice[]>([]);
  const [opnameDraft, setOpnameDraft] = useState<StockOpname | null>(null);
  const [opnameCounts, setOpnameCounts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [sourceOutlet, setSourceOutlet] = useState(activeOutlet?.id ?? "");
  const [targetOutlet, setTargetOutlet] = useState("");
  const [transferItem, setTransferItem] = useState("");
  const [transferQuantity, setTransferQuantity] = useState("1");
  const [transferItems, setTransferItems] = useState<Array<{ item_id: string; variant_id?: string; quantity: number; label: string }>>([]);
  const [variants, setVariants] = useState<ItemVariant[]>([]);
  const [transferVariant, setTransferVariant] = useState("");
  const [selectedPrice, setSelectedPrice] = useState("");
  const [pendingCancel, setPendingCancel] = useState<StockTransfer | null>(null);
  const [priceValue, setPriceValue] = useState("");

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
      const [outletList, itemList, transferList] = await Promise.all([
        apiClient.get<Outlet[]>("/tenant/outlets"),
        apiClient.get<ItemDetail[]>("/catalog/items"),
        apiClient.get<StockTransfer[]>("/inventory/transfers"),
      ]);
      setOutlets(outletList.filter((outlet) => outlet.is_active));
      const trackedItems = itemList.filter((item) => item.track_stock);
      setItems(trackedItems);
      setTransfers(transferList);
      const outletId = activeOutlet?.id ?? outletList[0]?.id;
      setOpnames(outletId ? await apiClient.get<StockOpname[]>(`/inventory/opnames?outlet_id=${outletId}`) : []);
      const optionGroups = await Promise.all(trackedItems.map(async (item) => ({
        item,
        variants: await apiClient.get<ItemVariant[]>(`/catalog/items/${item.id}/variants`).catch(() => []),
      })));
      setPriceOptions(optionGroups.flatMap(({ item, variants }) => variants.filter((variant) => variant.is_active).map((variant) => ({ item, variant }))));
      if (outletId) setPrices(await apiClient.get<OutletItemPrice[]>(`/inventory/outlet-prices?outlet_id=${outletId}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat transfer stok.");
    } finally {
      setLoading(false);
    }
  }, [activeOutlet?.id]);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  useEffect(() => {
    setSourceOutlet(activeOutlet?.id ?? "");
  }, [activeOutlet?.id]);

  useEffect(() => {
    if (!transferItem) {
      setVariants([]);
      setTransferVariant("");
      return;
    }
    let active = true;
    apiClient.get<ItemVariant[]>(`/catalog/items/${transferItem}/variants`).then((result) => {
      if (active) setVariants(result.filter((variant) => variant.is_active));
    }).catch(() => {
      if (active) setVariants([]);
    });
    return () => { active = false; };
  }, [transferItem]);

  const priceOptionsById = useMemo(() => new Map(priceOptions.map((option) => [option.variant.id, option])), [priceOptions]);

  async function changeStatus(transfer: StockTransfer, action: "send" | "receive" | "cancel") {
    setError(null);
    try {
      await apiClient.post(`/inventory/transfers/${transfer.id}/${action}`);
      toast.success(action === "send" ? "Transfer dikirim dan stok sumber dikurangi." : action === "receive" ? "Transfer diterima dan stok tujuan ditambahkan." : transfer.status === "sent" ? "Transfer dibatalkan; stok kembali ke outlet asal." : "Transfer dibatalkan.");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memperbarui transfer.");
    }
  }

  function addTransferItem() {
    const item = items.find((entry) => entry.id === transferItem);
    if (!item || Number(transferQuantity) <= 0) return;
    const variant = variants.find((entry) => entry.id === transferVariant);
    const key = `${item.id}:${variant?.id ?? ""}`;
    if (transferItems.some((entry) => `${entry.item_id}:${entry.variant_id ?? ""}` === key)) return setError("Item/varian sudah ditambahkan.");
    setTransferItems((current) => [...current, { item_id: item.id, variant_id: variant?.id, quantity: Number(transferQuantity), label: `${item.name}${variant ? ` · ${variant.name}` : ""}` }]);
    setTransferItem("");
    setTransferVariant("");
    setTransferQuantity("1");
  }

  async function createTransfer() {
    if (!sourceOutlet || !targetOutlet || transferItems.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      await apiClient.post("/inventory/transfers", {
        from_outlet_id: sourceOutlet,
        to_outlet_id: targetOutlet,
        items: transferItems.map(({ item_id, variant_id, quantity }) => ({ item_id, variant_id, quantity })),
      });
      setFormOpen(false);
      setTransferItems([]);
      setTargetOutlet("");
      toast.success("Draf transfer dibuat.");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal membuat transfer.");
    } finally {
      setSaving(false);
    }
  }

  function editPrice(row: OutletItemPrice) {
    setSelectedPrice(row.variant_id);
    setPriceValue(row.price);
  }

  async function submitPriceOverride() {
    if (!selectedPrice || priceValue === "") return;
    const entry = priceOptionsById.get(selectedPrice);
    if (!entry || !activeOutlet) return;
    setSaving(true);
    setError(null);
    try {
      await apiClient.put("/inventory/outlet-prices", { outlet_id: activeOutlet.id, item_id: entry.item.id, variant_id: entry.variant.id, price: Number(priceValue) });
      setSelectedPrice("");
      setPriceValue("");
      toast.success("Harga outlet disimpan.");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan harga outlet.");
    } finally {
      setSaving(false);
    }
  }

  async function createOpname() {
    if (!activeOutlet) return;
    setSaving(true);
    setError(null);
    try {
      await apiClient.post("/inventory/opnames", { outlet_id: activeOutlet.id });
      toast.success("Stock opname dibuat dengan snapshot stok saat ini.");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal membuat stock opname.");
    } finally { setSaving(false); }
  }

  function openOpname(opname: StockOpname) {
    setError(null);
    setOpnameDraft(opname);
    setOpnameCounts({});
  }

  const filledCounts = Object.entries(opnameCounts).filter(([, value]) => value !== "");

  async function updateCounts() {
    if (!opnameDraft || filledCounts.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      // Hanya baris yang diisi: server membandingkannya dengan stok sistem saat ini.
      await apiClient.put(`/inventory/opnames/${opnameDraft.id}/counts`, { items: filledCounts.map(([id, value]) => ({ id, counted_qty: Number(value) })) });
      toast.success("Hitungan fisik disimpan.");
      setOpnameDraft(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan hitungan.");
    } finally { setSaving(false); }
  }

  async function mutateOpname(opname: StockOpname, action: "complete" | "cancel") {
    setSaving(true);
    setError(null);
    try {
      await apiClient.post(`/inventory/opnames/${opname.id}/${action}`);
      toast.success(action === "complete" ? "Opname selesai; penyesuaian stok dicatat." : "Opname dibatalkan.");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memproses stock opname.");
    } finally { setSaving(false); }
  }

  if (!ready) return null;

  return (
    <Page width="wide">
      <PageHeader title="Transfer & Harga Outlet" description={`Stok dan harga per cabang${activeOutlet ? ` · ${activeOutlet.name}` : ""}`} action={tab === "transfers" ? <Button onClick={() => setFormOpen(true)}><Plus className="h-4 w-4" /> Transfer Baru</Button> : tab === "opnames" ? <Button onClick={() => void createOpname()} disabled={!activeOutlet || saving}><Plus className="h-4 w-4" /> Opname Baru</Button> : undefined} />
      <Tabs items={[{ value: "transfers", label: "Transfer Stok" }, { value: "opnames", label: "Stock Opname" }, { value: "prices", label: "Harga per Outlet" }]} value={tab} onChange={setTab} />
      {error && <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      {loading ? <SkeletonRegion label="Memuat transfer stok"><SkeletonRows rows={5} className="rounded-lg border border-border bg-card" /></SkeletonRegion> : tab === "transfers" ? (
        transfers.length === 0 ? <EmptyState icon={ArrowLeftRight} title="Belum ada transfer" description="Pindahkan stok antar outlet saat diperlukan." action={<Button size="sm" onClick={() => setFormOpen(true)}><Plus className="h-4 w-4" /> Transfer Baru</Button>} /> : (
          <div className="flex flex-col gap-3">{transfers.map((transfer) => (
            <Card key={transfer.id}><CardContent className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{transfer.transfer_number}</p><p className="text-sm text-muted-foreground">{transfer.from_outlet.name} → {transfer.to_outlet.name}</p></div><Badge variant={transfer.status === "received" ? "success" : transfer.status === "cancelled" ? "muted" : "warning"}>{STATUS_LABEL[transfer.status]}</Badge></div>
              <ul className="divide-y divide-border rounded-md border border-border">{transfer.items.map((line) => <li key={line.id} className="flex justify-between gap-3 px-3 py-2 text-sm"><span>{line.item.name}{line.variant ? ` · ${line.variant.name}` : ""}</span><span className="tabular-nums">{line.quantity}</span></li>)}</ul>
              <div className="flex flex-wrap justify-end gap-2">{transfer.status === "draft" && <><Button size="sm" variant="outline" onClick={() => void changeStatus(transfer, "cancel")}>Batalkan</Button><Button size="sm" onClick={() => void changeStatus(transfer, "send")}>Kirim & kurangi stok</Button></>}{transfer.status === "sent" && <><Button size="sm" variant="outline" onClick={() => setPendingCancel(transfer)}>Batalkan pengiriman</Button><Button size="sm" onClick={() => void changeStatus(transfer, "receive")}>Terima & tambah stok</Button></>}</div>
            </CardContent></Card>
          ))}</div>
        )
      ) : tab === "opnames" ? (
        opnames.length === 0 ? <EmptyState icon={ArrowLeftRight} title="Belum ada stock opname" description="Mulai opname baru untuk membandingkan stok fisik dengan catatan sistem." action={<Button size="sm" disabled={!activeOutlet || saving} onClick={() => void createOpname()}><Plus className="h-4 w-4" /> Opname Baru</Button>} /> : (
          <div className="flex flex-col gap-3">{opnames.map((opname) => (
            <Card key={opname.id}><CardContent className="flex flex-col gap-3 p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{opname.opname_number}</p><p className="text-sm text-muted-foreground">{opname.items.length} item · {new Date(opname.created_at).toLocaleDateString("id-ID")}</p></div><Badge variant={opname.status === "completed" ? "success" : opname.status === "cancelled" ? "muted" : "warning"}>{opname.status === "draft" ? "Draf" : opname.status === "completed" ? "Selesai" : "Dibatalkan"}</Badge></div><ul className="divide-y divide-border rounded-md border border-border">{opname.items.slice(0, 8).map((line) => <li key={line.id} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-sm"><span>{line.item.name}{line.variant ? ` · ${line.variant.name}` : ""}</span><span className="tabular-nums">Sistem {line.system_qty} · Fisik {line.counted_qty} · Selisih {line.difference ?? subtractMoney(line.counted_qty, line.system_qty)}</span></li>)}</ul>{opname.items.length > 8 && <p className="text-xs text-muted-foreground">Menampilkan 8 dari {opname.items.length} item.</p>}<div className="flex justify-end gap-2">{opname.status === "draft" && <><Button size="sm" variant="outline" onClick={() => void mutateOpname(opname, "cancel")}>Batalkan</Button><Button size="sm" variant="outline" onClick={() => openOpname(opname)}>Input hitungan</Button><Button size="sm" onClick={() => void mutateOpname(opname, "complete")}>Selesaikan opname</Button></>}</div></CardContent></Card>
          ))}</div>
        )
      ) : (
        <div className="flex flex-col gap-4">
          {!activeOutlet && <p className="rounded-lg bg-warning/10 px-4 py-3 text-sm">Pilih outlet aktif untuk mengelola harga.</p>}
          <Card><CardContent className="p-0">{prices.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Belum ada harga override untuk outlet ini.</p> : <ul className="divide-y divide-border">{prices.map((row) => <li key={`${row.item_id}:${row.variant_id}`} className="flex items-center gap-3 px-4 py-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{row.item.name} · {row.variant.name}</p><p className="text-xs text-muted-foreground">Harga dasar {formatCurrency(row.item.base_price)}</p></div><span className="text-sm font-semibold tabular-nums">{formatCurrency(row.price)}</span><Button size="sm" variant="outline" onClick={() => void editPrice(row)}>Ubah</Button></li>)}</ul>}</CardContent></Card>
          <Card><CardContent className="flex flex-col gap-3 p-4"><h2 className="text-sm font-semibold">Tambah / ubah harga varian</h2><div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"><div className="flex flex-col gap-1.5"><Label htmlFor="price-variant">Varian</Label><Select id="price-variant" value={selectedPrice} onChange={(event) => { setSelectedPrice(event.target.value); const existing = prices.find((price) => price.variant_id === event.target.value); setPriceValue(existing?.price ?? ""); }} disabled={!activeOutlet}><option value="">Pilih varian</option>{priceOptions.map(({ item, variant }) => <option key={variant.id} value={variant.id}>{item.name} · {variant.name}</option>)}</Select></div><div className="flex flex-col gap-1.5"><Label htmlFor="outlet-price">Harga outlet (Rp)</Label><Input id="outlet-price" inputMode="numeric" value={priceValue} onChange={(event) => setPriceValue(event.target.value)} disabled={!selectedPrice} /></div><Button disabled={!selectedPrice || !priceValue || saving || !activeOutlet} onClick={() => void submitPriceOverride()}>{saving ? "Menyimpan..." : "Simpan harga"}</Button></div></CardContent></Card>
        </div>
      )}
      <Modal open={opnameDraft !== null} onClose={() => setOpnameDraft(null)} title={`Hitungan ${opnameDraft?.opname_number ?? "stock opname"}`}>
        <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto overscroll-contain">
          <p className="text-xs text-muted-foreground">Isi hanya barang yang Anda hitung sekarang. Selisih dihitung terhadap stok saat disimpan, jadi penjualan sesudahnya tidak tertimpa.</p>
          {opnameDraft?.items.map((line) => (
            <div key={line.id} className="grid grid-cols-[1fr_7rem] items-center gap-3 border-b border-border pb-2">
              <Label htmlFor={`count-${line.id}`}>
                {line.item.name}{line.variant ? ` · ${line.variant.name}` : ""}
                <span className="block text-xs text-muted-foreground">Sistem {Number(line.system_qty)}{line.item.unit ? ` ${line.item.unit.symbol}` : ""} · Fisik {Number(line.counted_qty)}</span>
              </Label>
              <Input id={`count-${line.id}`} type="number" min="0" step="any" placeholder="Hitung" value={opnameCounts[line.id] ?? ""} onChange={(event) => setOpnameCounts((current) => ({ ...current, [line.id]: event.target.value }))} />
            </div>
          ))}
          {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpnameDraft(null)}>Tutup</Button><Button disabled={saving || filledCounts.length === 0} onClick={() => void updateCounts()}>{saving ? "Menyimpan..." : "Simpan hitungan"}</Button></div>
        </div>
      </Modal>
      <ConfirmDialog
        open={pendingCancel !== null}
        title="Batalkan pengiriman"
        description={pendingCancel ? `Stok ${pendingCancel.transfer_number} akan kembali ke ${pendingCancel.from_outlet.name}. Lakukan hanya bila barang tidak sampai ke tujuan.` : ""}
        confirmLabel="Batalkan transfer"
        destructive
        onConfirm={() => {
          if (pendingCancel) void changeStatus(pendingCancel, "cancel");
          setPendingCancel(null);
        }}
        onClose={() => setPendingCancel(null)}
      />
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Buat transfer stok">
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2"><div className="flex flex-col gap-1.5"><Label htmlFor="source-outlet">Dari outlet</Label><Select id="source-outlet" value={sourceOutlet} onChange={(event) => setSourceOutlet(event.target.value)}><option value="">Pilih outlet</option>{outlets.map((outlet) => <option key={outlet.id} value={outlet.id}>{outlet.name}</option>)}</Select></div><div className="flex flex-col gap-1.5"><Label htmlFor="target-outlet">Ke outlet</Label><Select id="target-outlet" value={targetOutlet} onChange={(event) => setTargetOutlet(event.target.value)}><option value="">Pilih outlet</option>{outlets.filter((outlet) => outlet.id !== sourceOutlet).map((outlet) => <option key={outlet.id} value={outlet.id}>{outlet.name}</option>)}</Select></div></div>
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_8rem_auto] sm:items-end"><div className="flex flex-col gap-1.5"><Label htmlFor="transfer-item">Item</Label><Select id="transfer-item" value={transferItem} onChange={(event) => setTransferItem(event.target.value)}><option value="">Pilih item</option>{items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></div><div className="flex flex-col gap-1.5"><Label htmlFor="transfer-variant">Varian</Label><Select id="transfer-variant" value={transferVariant} onChange={(event) => setTransferVariant(event.target.value)} disabled={!variants.length}><option value="">Tanpa varian</option>{variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name}</option>)}</Select></div><div className="flex flex-col gap-1.5"><Label htmlFor="transfer-qty">Jumlah</Label><Input id="transfer-qty" type="number" min="0.001" step="any" value={transferQuantity} onChange={(event) => setTransferQuantity(event.target.value)} /></div><Button type="button" variant="outline" onClick={addTransferItem}>Tambah</Button></div>
          {transferItems.length > 0 && <ul className="divide-y divide-border rounded-lg border border-border">{transferItems.map((line) => <li key={`${line.item_id}:${line.variant_id ?? ""}`} className="flex justify-between px-3 py-2 text-sm"><span>{line.label}</span><span>{line.quantity}</span></li>)}</ul>}
          {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setFormOpen(false)}>Batal</Button><Button disabled={saving || !sourceOutlet || !targetOutlet || sourceOutlet === targetOutlet || transferItems.length === 0} onClick={() => void createTransfer()}>{saving ? "Menyimpan..." : "Simpan draf"}</Button></div>
        </div>
      </Modal>
    </Page>
  );
}
