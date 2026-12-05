"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, SearchX, TriangleAlert } from "lucide-react";
import { ModifierGroupEditor, type EditorIngredient, type EditorProduct } from "@/components/catalog/modifier-group-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { RowMenu } from "@/components/ui/row-menu";
import { SearchInput } from "@/components/ui/search-input";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { adjustmentText, GROUP_TEMPLATES, isBroken, minRequired, ruleText } from "@/lib/modifiers";
import { toast } from "@/lib/stores/toast-store";
import type { CatalogItem, Category, ItemDetail, ModifierGroupDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

type Filter = "all" | "required" | "optional" | "unused" | "broken";

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] items-start gap-3";
const MAX_CHIPS = 6;
const MAX_PRODUCT_NAMES = 3;

const usedIn = (g: ModifierGroupDetail) => g.item_modifier_groups.length;

function matches(group: ModifierGroupDetail, filter: Filter) {
  if (filter === "required") return minRequired(group) > 0;
  if (filter === "optional") return minRequired(group) === 0;
  if (filter === "unused") return usedIn(group) === 0;
  if (filter === "broken") return isBroken(group);
  return true;
}

type EditorState = { group: ModifierGroupDetail | null; focusProducts?: boolean; key: number };

export default function ModifiersPage() {
  const ready = useManagementGuard();
  const [groups, setGroups] = useState<ModifierGroupDetail[]>([]);
  const [items, setItems] = useState<Array<CatalogItem & ItemDetail>>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ModifierGroupDetail | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(async () => {
    setError(null);
    try {
      const [rows, catalog, cats] = await Promise.all([
        apiClient.get<ModifierGroupDetail[]>("/catalog/modifier-groups"),
        apiClient.get<Array<CatalogItem & ItemDetail>>("/catalog/items"),
        apiClient.get<Category[]>("/catalog/categories"),
      ]);
      setGroups(rows);
      setItems(catalog);
      setCategories(cats);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat pilihan tambahan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const itemName = useMemo(() => new Map(items.map((i) => [i.id, i.name])), [items]);
  // Bahan baku tidak dijual dengan pilihan → tidak ditawarkan sebagai produk pemakai.
  const products: EditorProduct[] = useMemo(
    () =>
      items
        .filter((i) => i.item_type !== "ingredient")
        .map((i) => ({ id: i.id, name: i.name, category: i.category_id ? (categoryName.get(i.category_id) ?? null) : null })),
    [items, categoryName],
  );
  const ingredients: EditorIngredient[] = useMemo(
    () => items.filter((i) => i.track_stock && i.variant_count === 0).map((i) => ({ id: i.id, name: i.name })),
    [items],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups.filter(
      (g) => matches(g, filter) && (!q || [g.name, ...g.modifiers.map((m) => m.name)].some((v) => v.toLowerCase().includes(q))),
    );
  }, [groups, query, filter]);

  const openEditor = (group: ModifierGroupDetail | null, focusProducts = false) =>
    setEditor({ group, focusProducts, key: Date.now() });

  async function handleDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/catalog/modifier-groups/${pendingDelete.id}`);
      toast.success(`Grup ${pendingDelete.name} dihapus.`);
      void load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menghapus grup.");
    } finally {
      setPendingDelete(null);
      setDeleting(false);
    }
  }

  if (!ready) return null;

  const unusedCount = groups.filter((g) => usedIn(g) === 0).length;

  return (
    <Page width="full">
      <PageHeader
        title="Pilihan Tambahan"
        description="Topping, level pedas, suhu, dan pilihan lain yang ditanyakan kasir saat menjual produk."
        backHref="/catalog"
        backLabel="Produk"
        action={
          <Button onClick={() => openEditor(null)}>
            <Plus className="h-4 w-4" /> Grup Baru
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRegion label="Memuat pilihan tambahan" className={GRID}>
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-44" />
              <div className="flex gap-2">
                <Skeleton className="h-7 w-20 rounded-full" />
                <Skeleton className="h-7 w-24 rounded-full" />
                <Skeleton className="h-7 w-16 rounded-full" />
              </div>
            </div>
          ))}
        </SkeletonRegion>
      ) : groups.length === 0 ? (
        !error && <Onboarding onCreate={() => openEditor(null)} />
      ) : (
        <>
          {unusedCount > 0 && filter !== "unused" && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-card px-4 py-3 text-sm">
              <span className="flex items-center gap-2">
                <TriangleAlert aria-hidden className="h-4 w-4 shrink-0 text-warning" />
                {unusedCount} grup belum dipasang ke produk, jadi belum muncul di kasir.
              </span>
              <Button size="sm" variant="outline" onClick={() => setFilter("unused")}>
                Lihat
              </Button>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <SearchInput value={query} onChange={setQuery} label="Cari pilihan" placeholder="Cari grup atau pilihan…" className="w-full xl:w-[26rem]" />
            <FilterChips
              label="Filter grup"
              value={filter}
              onChange={setFilter}
              options={(
                [
                  ["all", "Semua"],
                  ["required", "Wajib"],
                  ["optional", "Boleh dilewati"],
                  ["unused", "Belum dipasang"],
                  ["broken", "Perlu diperbaiki"],
                ] as const
              )
                .map(([value, label]) => ({ value, label, count: groups.filter((g) => matches(g, value)).length }))
                .filter((o) => o.value === "all" || o.value === "required" || o.value === "optional" || o.count > 0 || filter === o.value)}
            />
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Tidak ada grup yang cocok"
              description="Ubah kata kunci atau filter."
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setQuery("");
                    setFilter("all");
                  }}
                >
                  Reset filter
                </Button>
              }
            />
          ) : (
            <ul className={GRID}>
              {visible.map((group) => (
                <GroupCard
                  key={group.id}
                  group={group}
                  itemName={(id) => itemName.get(id)}
                  onOpen={() => openEditor(group)}
                  onAttach={() => openEditor(group, true)}
                  onDelete={() => setPendingDelete(group)}
                />
              ))}
            </ul>
          )}
        </>
      )}

      {editor && (
        <ModifierGroupEditor
          key={editor.key}
          group={editor.group}
          focusProducts={editor.focusProducts}
          products={products}
          ingredients={ingredients}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            void load();
          }}
        />
      )}
      <ConfirmDialog
        open={!!pendingDelete}
        title="Hapus grup pilihan?"
        description={`"${pendingDelete?.name ?? ""}" tidak akan muncul lagi di ${pendingDelete ? usedIn(pendingDelete) : 0} produk yang memakainya. Riwayat penjualan tetap tersimpan.`}
        confirmLabel="Hapus"
        destructive
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setPendingDelete(null)}
      />
    </Page>
  );
}

function GroupCard({
  group,
  itemName,
  onOpen,
  onAttach,
  onDelete,
}: {
  group: ModifierGroupDetail;
  itemName: (id: string) => string | undefined;
  onOpen: () => void;
  onAttach: () => void;
  onDelete: () => void;
}) {
  const broken = isBroken(group);
  const required = minRequired(group) > 0;
  const active = group.modifiers.filter((m) => m.is_active);
  const inactive = group.modifiers.length - active.length;
  const names = group.item_modifier_groups.map((l) => itemName(l.item_id)).filter((n): n is string => !!n);
  const used = group.item_modifier_groups.length;

  return (
    <li className={cn("flex flex-col rounded-2xl border bg-card transition-colors hover:border-primary/50", broken ? "border-warning/60" : "border-border")}>
      <div className="flex items-start gap-2 pb-3 pl-4 pr-2 pt-3">
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <h2 className="truncate text-base font-semibold">{group.name}</h2>
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Badge variant={required ? "default" : "muted"}>{required ? "Wajib" : "Boleh dilewati"}</Badge>
            <span className="text-xs text-muted-foreground">{ruleText(group)}</span>
          </span>
        </button>
        <RowMenu
          label={`Aksi grup ${group.name}`}
          items={[
            { label: "Ubah grup", onSelect: onOpen },
            { label: "Pasang ke produk", onSelect: onAttach },
            { label: "Hapus grup", onSelect: onDelete, destructive: true },
          ]}
        />
      </div>

      <button type="button" onClick={onOpen} className="flex flex-wrap gap-1.5 px-4 pb-3 text-left focus-visible:outline-none" tabIndex={-1}>
        {active.length === 0 ? (
          <span className="text-sm text-muted-foreground">Belum ada pilihan aktif.</span>
        ) : (
          <>
            {active.slice(0, MAX_CHIPS).map((m) => (
              <span key={m.id} className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs">
                <span className="font-medium">{m.name}</span>
                {adjustmentText(m.price_adjustment) && <span className="tabular-nums text-muted-foreground">{adjustmentText(m.price_adjustment)}</span>}
              </span>
            ))}
            {active.length > MAX_CHIPS && <span className="px-1 py-1 text-xs text-muted-foreground">+{active.length - MAX_CHIPS} lagi</span>}
          </>
        )}
        {inactive > 0 && <span className="px-1 py-1 text-xs text-muted-foreground">· {inactive} nonaktif</span>}
      </button>

      {broken && (
        <p className="border-t border-border bg-warning/10 px-4 py-2 text-xs text-warning">
          Pilihan aktif kurang dari minimal {minRequired(group)} — produk pemakai grup ini tidak bisa dijual.
        </p>
      )}

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
        {used === 0 ? (
          <>
            <span className="text-xs font-medium text-warning">Belum dipasang ke produk</span>
            <Button size="sm" variant="outline" className="h-8 shrink-0" onClick={onAttach}>
              Pasang ke produk
            </Button>
          </>
        ) : (
          <button type="button" onClick={onAttach} className="min-w-0 truncate text-left text-xs text-muted-foreground hover:text-primary">
            Dipakai di <span className="font-medium text-foreground">{used} produk</span>
            {names.length > 0 && `: ${names.slice(0, MAX_PRODUCT_NAMES).join(", ")}${used > MAX_PRODUCT_NAMES ? `, +${used - MAX_PRODUCT_NAMES}` : ""}`}
          </button>
        )}
      </div>
    </li>
  );
}

/** Halaman kosong: jelaskan konsepnya lewat contoh, bukan definisi. */
function Onboarding({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-dashed border-border bg-card px-6 py-8">
      <div className="max-w-xl">
        <h2 className="text-base font-semibold">Apa itu pilihan tambahan?</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Pertanyaan yang muncul di kasir saat produk diketuk, mis. “Level pedasnya?” atau “Mau tambah topping?”. Buat satu grup,
          lalu pasang ke produk mana saja.
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {GROUP_TEMPLATES.map((t) => (
          <li key={t.name} className="rounded-xl border border-border p-3">
            <p className="text-sm font-semibold">{t.name}</p>
            <p className="text-xs text-muted-foreground">{t.hint}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              {t.options.map((o) => `${o.name}${o.price ? ` ${adjustmentText(o.price)}` : ""}`).join(" · ")}
            </p>
          </li>
        ))}
      </ul>
      <div>
        <Button onClick={onCreate}>
          <Plus className="h-4 w-4" /> Buat grup pertama
        </Button>
      </div>
    </div>
  );
}
