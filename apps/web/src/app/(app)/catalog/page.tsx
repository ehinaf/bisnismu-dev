"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FileUp, ListChecks, PackageOpen, Plus, SearchX } from "lucide-react";
import { ItemFormModal } from "@/components/catalog/item-form-modal";
import { AvatarBlock } from "@/components/ui/avatar-block";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, DataTableSkeleton, ResultCount, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { apiClient, ApiError, assetUrl } from "@/lib/api-client";
import { ITEM_TYPE_LABEL, marginOf } from "@/lib/catalog";
import { formatCurrency, formatPercent } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { addMoney, decimal } from "@/lib/money";
import { toast } from "@/lib/stores/toast-store";
import type { CatalogItem, Category, ItemDetail, ItemType, Unit } from "@/lib/types";

// GET /catalog/items juga mengirim jumlah varian & grup modifier tiap item.
type Row = ItemDetail & Partial<Pick<CatalogItem, "variant_count" | "modifier_group_count">>;

type TypeFilter = "all" | ItemType | "no_cost";
type Sort = "name" | "price_desc" | "price_asc" | "margin_asc";

const needsCost = (i: Row) => (i.item_type === "product" || i.item_type === "ingredient") && Number(i.cost_price) <= 0;
const rowMargin = (i: Row) =>
  i.pricing_type === "open" || i.item_type === "ingredient" ? null : marginOf(i.base_price, i.cost_price);

export default function CatalogPage() {
  const ready = useManagementGuard();
  const [items, setItems] = useState<Row[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // `key` tetap selama modal terbuka supaya isian tidak ter-reset saat data dimuat ulang.
  const [editor, setEditor] = useState<{ key: number; item: Row | null } | null>(null);
  const [pendingDeactivate, setPendingDeactivate] = useState<Row | null>(null);
  const [deactivating, setDeactivating] = useState(false);

  const [query, setQuery] = useState("");
  const [type, setType] = useState<TypeFilter>("all");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<Sort>("name");

  const load = useCallback(async () => {
    setError(null);
    try {
      const [itemList, categoryList, unitList] = await Promise.all([
        apiClient.get<Row[]>("/catalog/items"),
        apiClient.get<Category[]>("/catalog/categories"),
        apiClient.get<Unit[]>("/catalog/units"),
      ]);
      setItems(itemList);
      setCategories(categoryList);
      setUnits(unitList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat data katalog.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  const openEditor = (item: Row | null) => setEditor({ key: Date.now(), item });
  // Produk baru: sorot jenis yang paling sering dipakai usaha ini (laundry → Jasa, warung → Barang).
  const defaultType = useMemo<ItemType>(() => {
    const tally = new Map<ItemType, number>();
    for (const i of items) if (i.item_type !== "ingredient") tally.set(i.item_type, (tally.get(i.item_type) ?? 0) + 1);
    let best: ItemType = "product";
    for (const [t, n] of tally) if (n > (tally.get(best) ?? 0)) best = t;
    return best;
  }, [items]);

  async function handleDeactivate() {
    if (!pendingDeactivate) return;
    setDeactivating(true);
    try {
      await apiClient.delete(`/catalog/items/${pendingDeactivate.id}`);
      toast.success(`${pendingDeactivate.name} dinonaktifkan.`);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menonaktifkan produk.");
    } finally {
      setPendingDeactivate(null);
      setDeactivating(false);
    }
  }

  const categoryNames = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const categoryName = (id: string | null) => (id ? categoryNames.get(id) : null) ?? "Tanpa kategori";

  const stats = useMemo(() => {
    const count = (t: ItemType) => items.filter((i) => i.item_type === t).length;
    const margins = items.map(rowMargin).filter((m) => m !== null);
    return {
      products: count("product"),
      services: count("service"),
      bundles: count("bundle"),
      ingredients: count("ingredient"),
      uncategorized: items.filter((i) => !i.category_id).length,
      noCost: items.filter(needsCost).length,
      marginCount: margins.length,
      averageMargin: margins.length
        ? decimal(addMoney(...margins.map((m) => m.percent)))
            .dividedBy(margins.length)
            .toDecimalPlaces(1)
            .toNumber()
        : null,
    };
  }, [items]);

  const typeOptions = useMemo(() => {
    const options: Array<{ value: TypeFilter; label: string; count: number }> = [
      { value: "all", label: "Semua", count: items.length },
    ];
    (Object.keys(ITEM_TYPE_LABEL) as ItemType[]).forEach((value) => {
      const count = items.filter((i) => i.item_type === value).length;
      if (count > 0) options.push({ value, label: ITEM_TYPE_LABEL[value], count });
    });
    if (stats.noCost > 0 || type === "no_cost") {
      options.push({ value: "no_cost", label: "Tanpa HPP", count: stats.noCost });
    }
    return options;
  }, [items, stats.noCost, type]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = items.filter((i) => {
      if (type === "no_cost" ? !needsCost(i) : type !== "all" && i.item_type !== type) return false;
      if (category !== "all" && (i.category_id ?? "") !== category) return false;
      return !q || [i.name, i.sku, i.barcode].some((v) => v?.toLowerCase().includes(q));
    });
    // Daftar dari server sudah urut nama.
    if (sort === "name") return filtered;
    if (sort === "margin_asc") {
      const value = (i: Row) => rowMargin(i)?.percent ?? Number.POSITIVE_INFINITY;
      return [...filtered].sort((a, b) => value(a) - value(b));
    }
    const direction = sort === "price_asc" ? 1 : -1;
    return [...filtered].sort((a, b) => direction * decimal(a.base_price).comparedTo(b.base_price));
  }, [items, query, type, category, sort]);

  const filtered = query.trim() !== "" || type !== "all" || category !== "all";
  function resetFilters() {
    setQuery("");
    setType("all");
    setCategory("all");
  }

  const priceLabel = (i: Row) =>
    i.pricing_type === "open" ? (
      <span className="text-muted-foreground">Harga bebas</span>
    ) : i.item_type === "ingredient" && Number(i.base_price) <= 0 ? (
      <span className="text-muted-foreground">Tidak dijual</span>
    ) : (
      <span className="font-semibold">{formatCurrency(i.base_price)}</span>
    );

  const identity = (i: Row) => (
    <span className="flex min-w-0 items-center gap-3">
      {i.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- URL foto bebas dari pengguna
        <img src={assetUrl(i.image_url)!} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
      ) : (
        <AvatarBlock name={i.name} seed={i.category_id} />
      )}
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium">{i.name}</span>
          {!!i.variant_count && <Badge variant="muted">{i.variant_count} varian</Badge>}
          {!!i.modifier_group_count && <Badge variant="muted">Pilihan tambahan</Badge>}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {[i.sku, i.barcode].filter(Boolean).join(" · ") || "Tanpa SKU"}
        </span>
      </span>
    </span>
  );

  const columns: Array<Column<Row>> = [
    { key: "name", header: "Produk", cell: identity },
    {
      key: "category",
      header: "Kategori",
      from: "lg",
      cell: (i) => <span className="text-muted-foreground">{categoryName(i.category_id)}</span>,
    },
    {
      key: "type",
      header: "Jenis",
      from: "xl",
      cell: (i) => <span className="text-muted-foreground">{ITEM_TYPE_LABEL[i.item_type]}</span>,
    },
    {
      key: "cost",
      header: "HPP",
      align: "right",
      from: "xl",
      cell: (i) =>
        Number(i.cost_price) > 0 ? (
          <span className="text-muted-foreground">{formatCurrency(i.cost_price)}</span>
        ) : needsCost(i) ? (
          <Badge variant="warning">Belum diisi</Badge>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "margin",
      header: "Margin",
      align: "right",
      from: "lg",
      cell: (i) => {
        const margin = rowMargin(i);
        if (!margin) return <span className="text-muted-foreground">—</span>;
        return (
          <span className={margin.profit < 0 ? "text-destructive" : undefined}>{formatPercent(margin.percent)}</span>
        );
      },
    },
    { key: "price", header: "Harga jual", align: "right", cell: priceLabel },
  ];

  if (!ready) return null;

  return (
    <Page width="full">
      <PageHeader
        title="Produk"
        description="Barang, jasa, paket, dan bahan baku yang Anda jual atau pakai"
        action={
          <>
            <Link href="/catalog/modifiers" className={buttonVariants({ variant: "outline" })}>
              <ListChecks className="h-4 w-4" /> Pilihan Tambahan
            </Link>
            <Link href="/catalog/import" className={buttonVariants({ variant: "outline" })}>
              <FileUp className="h-4 w-4" /> Impor
            </Link>
            <Button onClick={() => openEditor(null)}>
              <Plus className="h-4 w-4" /> Produk Baru
            </Button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <>
          <SkeletonStatCards count={4} className="lg:grid-cols-4" />
          <DataTableSkeleton label="Memuat produk" />
        </>
      ) : items.length === 0 ? (
        !error && (
          <EmptyState
            icon={PackageOpen}
            title="Belum ada produk"
            description="Tambahkan produk pertama Anda — barang, jasa, atau menu. Sudah punya daftar di Excel? Impor sekaligus."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" onClick={() => openEditor(null)}>
                  <Plus className="h-4 w-4" /> Produk Baru
                </Button>
                <Link href="/catalog/import" className={buttonVariants({ size: "sm", variant: "outline" })}>
                  <FileUp className="h-4 w-4" /> Impor dari Excel
                </Link>
              </div>
            }
          />
        )
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label="Produk aktif"
              value={String(items.length)}
              hint={[
                stats.products && `${stats.products} barang`,
                stats.services && `${stats.services} jasa`,
                stats.bundles && `${stats.bundles} paket`,
                stats.ingredients && `${stats.ingredients} bahan`,
              ]
                .filter(Boolean)
                .join(" · ")}
            />
            <StatCard
              label="Kategori"
              value={String(categories.length)}
              hint={stats.uncategorized ? `${stats.uncategorized} produk tanpa kategori` : "Semua produk berkategori"}
            />
            <StatCard
              label="Rata-rata margin"
              value={stats.averageMargin === null ? "—" : formatPercent(stats.averageMargin)}
              hint={stats.marginCount ? `Dari ${stats.marginCount} produk ber-HPP` : "Isi HPP untuk melihat margin"}
            />
            <StatCard
              label="Belum ada HPP"
              value={String(stats.noCost)}
              hint={stats.noCost ? "Laba di laporan jadi terlalu besar" : "HPP barang sudah lengkap"}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <SearchInput
              value={query}
              onChange={setQuery}
              label="Cari produk"
              placeholder="Cari nama, SKU, atau barcode…"
              className="w-full sm:w-auto sm:min-w-[16rem] sm:flex-1 xl:max-w-[26rem]"
            />
            <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
              <Select
                aria-label="Filter kategori"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-10 rounded-xl sm:w-48"
              >
                <option value="all">Semua kategori</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                {stats.uncategorized > 0 && <option value="">Tanpa kategori</option>}
              </Select>
              <Select
                aria-label="Urutkan"
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
                className="h-10 rounded-xl sm:w-48"
              >
                <option value="name">Nama A–Z</option>
                <option value="price_desc">Harga tertinggi</option>
                <option value="price_asc">Harga terendah</option>
                <option value="margin_asc">Margin terkecil</option>
              </Select>
            </div>
            <FilterChips
              className="w-full"
              label="Filter jenis"
              options={typeOptions}
              value={type}
              onChange={setType}
            />
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Tidak ada produk yang cocok"
              description="Ubah kata kunci atau filter."
              action={
                <Button size="sm" variant="outline" onClick={resetFilters}>
                  Reset filter
                </Button>
              }
            />
          ) : (
            <DataTable
              label="Daftar produk"
              columns={columns}
              rows={visible}
              rowKey={(i) => i.id}
              rowLabel={(i) => i.name}
              onRowClick={openEditor}
              actions={(i) => [
                { label: "Ubah", onSelect: () => openEditor(i) },
                { label: "Nonaktifkan", onSelect: () => setPendingDeactivate(i), destructive: true },
              ]}
              mobile={(i) => (
                <span className="flex items-center justify-between gap-3">
                  {identity(i)}
                  <span className="shrink-0 text-sm tabular-nums">{priceLabel(i)}</span>
                </span>
              )}
              footer={
                <ResultCount
                  shown={visible.length}
                  total={items.length}
                  noun="produk"
                  onReset={filtered ? resetFilters : undefined}
                />
              }
            />
          )}
        </>
      )}

      {editor && (
        <ItemFormModal
          key={editor.key}
          item={editor.item}
          defaultType={defaultType}
          categories={categories}
          units={units}
          onCategoryAdded={(c) => setCategories((prev) => [...prev, c])}
          onUnitAdded={(u) => setUnits((prev) => [...prev, u])}
          onSaved={() => void load()}
          onClose={() => setEditor(null)}
        />
      )}

      <ConfirmDialog
        open={!!pendingDeactivate}
        title="Nonaktifkan produk?"
        description={`"${pendingDeactivate?.name ?? ""}" tidak akan muncul lagi di layar kasir.`}
        confirmLabel="Nonaktifkan"
        destructive
        busy={deactivating}
        onConfirm={() => void handleDeactivate()}
        onClose={() => setPendingDeactivate(null)}
      />
    </Page>
  );
}
