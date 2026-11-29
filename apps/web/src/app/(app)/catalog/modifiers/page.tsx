"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ListChecks, Plus, SearchX } from "lucide-react";
import { ModifierDialog, type IngredientOption } from "@/components/catalog/modifier-dialog";
import { ModifierGroupDialog } from "@/components/catalog/modifier-group-dialog";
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
import { Skeleton, SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { CatalogItem, ItemDetail, ModifierDetail, ModifierGroupDetail } from "@/lib/types";

type Filter = "all" | "required" | "optional" | "broken";

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] items-start gap-3";

function ruleLabel(group: ModifierGroupDetail) {
  if (group.selection_type === "single") return "Pilih satu";
  if (!group.is_required) return `Maksimal ${group.max_select}`;
  return group.min_select < group.max_select
    ? `Pilih ${group.min_select}–${group.max_select}`
    : `Pilih ${group.max_select}`;
}

function priceLabel(value: string) {
  const amount = Number(value);
  if (amount === 0) return "Gratis";
  return `${amount > 0 ? "+" : "−"} ${formatCurrency(Math.abs(amount))}`;
}

/** Pilihan aktif kurang dari minimal → produk pemakai grup ini tidak bisa dijual. */
const isBroken = (g: ModifierGroupDetail) => g.modifiers.filter((m) => m.is_active).length < g.min_select;

function matches(group: ModifierGroupDetail, filter: Filter) {
  if (filter === "required") return group.is_required;
  if (filter === "optional") return !group.is_required;
  if (filter === "broken") return isBroken(group);
  return true;
}

export default function ModifiersPage() {
  const ready = useManagementGuard();
  const [groups, setGroups] = useState<ModifierGroupDetail[]>([]);
  const [items, setItems] = useState<Array<CatalogItem & ItemDetail>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [groupForm, setGroupForm] = useState<{ group: ModifierGroupDetail | null } | null>(null);
  const [modifierForm, setModifierForm] = useState<{
    group: ModifierGroupDetail;
    modifier: ModifierDetail | null;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ModifierGroupDetail | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(async () => {
    setError(null);
    try {
      const [rows, catalog] = await Promise.all([
        apiClient.get<ModifierGroupDetail[]>("/catalog/modifier-groups"),
        apiClient.get<Array<CatalogItem & ItemDetail>>("/catalog/items"),
      ]);
      setGroups(rows);
      setItems(catalog);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat modifier.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  const ingredients: IngredientOption[] = items.filter((i) => i.track_stock && i.variant_count === 0);

  async function toggleModifier(group: ModifierGroupDetail, modifier: ModifierDetail) {
    try {
      await apiClient.patch(`/catalog/modifier-groups/${group.id}/modifiers/${modifier.id}`, {
        is_active: !modifier.is_active,
      });
      toast.success(modifier.is_active ? `${modifier.name} dinonaktifkan.` : `${modifier.name} diaktifkan.`);
      void load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mengubah pilihan.");
    }
  }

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

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups.filter(
      (g) =>
        matches(g, filter) &&
        (!q || [g.name, ...g.modifiers.map((m) => m.name)].some((v) => v.toLowerCase().includes(q))),
    );
  }, [groups, query, filter]);

  if (!ready) return null;

  const newGroup = (size?: "sm") => (
    <Button size={size} onClick={() => setGroupForm({ group: null })}>
      <Plus className="h-4 w-4" /> Grup Baru
    </Button>
  );

  return (
    <Page width="full">
      <PageHeader
        title="Modifier"
        description="Topping, level pedas, dan pilihan lain. Pasang grup ke produk lewat menu Produk → Ubah."
        backHref="/catalog"
        backLabel="Produk"
        action={newGroup()}
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRegion label="Memuat modifier" className={GRID}>
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="rounded-2xl border border-border bg-card">
              <div className="flex flex-col gap-2 p-4">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-44" />
              </div>
              <SkeletonRows rows={3} className="border-t border-border" />
            </div>
          ))}
        </SkeletonRegion>
      ) : groups.length === 0 ? (
        !error && (
          <EmptyState
            icon={ListChecks}
            title="Belum ada grup modifier"
            description="Contoh: grup Level Pedas (pilih satu) atau Topping (boleh lebih dari satu)."
            action={newGroup("sm")}
          />
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <SearchInput
              value={query}
              onChange={setQuery}
              label="Cari modifier"
              placeholder="Cari grup atau pilihan…"
              className="w-full xl:w-[26rem]"
            />
            <FilterChips
              label="Filter grup"
              value={filter}
              onChange={setFilter}
              options={(
                [
                  ["all", "Semua"],
                  ["required", "Wajib"],
                  ["optional", "Opsional"],
                  ["broken", "Perlu diperbaiki"],
                ] as const
              )
                .map(([value, label]) => ({ value, label, count: groups.filter((g) => matches(g, value)).length }))
                .filter((o) => o.value !== "broken" || o.count > 0 || filter === "broken")}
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
                <li
                  key={group.id}
                  className={cn("rounded-2xl border bg-card", isBroken(group) ? "border-warning/60" : "border-border")}
                >
                  <div className="flex items-start gap-2 py-3 pl-4 pr-2">
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-base font-semibold">{group.name}</h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge variant={group.is_required ? "default" : "muted"}>
                          {group.is_required ? "Wajib" : "Opsional"}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {ruleLabel(group)} · dipakai {group._count.item_modifier_groups} produk
                        </span>
                      </div>
                    </div>
                    <RowMenu
                      label={`Aksi grup ${group.name}`}
                      items={[
                        { label: "Ubah grup", onSelect: () => setGroupForm({ group }) },
                        { label: "Hapus grup", onSelect: () => setPendingDelete(group), destructive: true },
                      ]}
                    />
                  </div>
                  {isBroken(group) && (
                    <p className="border-t border-border bg-warning/10 px-4 py-2 text-xs text-warning">
                      Pilihan aktif kurang dari minimal {group.min_select} — produk yang memakai grup ini tidak bisa
                      dijual.
                    </p>
                  )}
                  {group.modifiers.length === 0 ? (
                    <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
                      Belum ada pilihan di grup ini.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border border-t border-border">
                      {group.modifiers.map((modifier) => {
                        const ingredient = items.find((i) => i.id === modifier.ingredient_item_id);
                        return (
                          <li key={modifier.id} className="flex items-center gap-3 py-1.5 pl-4 pr-2">
                            <button
                              type="button"
                              onClick={() => setModifierForm({ group, modifier })}
                              className="min-w-0 flex-1 rounded-lg py-0.5 text-left hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <span className="flex items-center gap-2">
                                <span
                                  className={cn(
                                    "truncate text-sm font-medium",
                                    !modifier.is_active && "text-muted-foreground",
                                  )}
                                >
                                  {modifier.name}
                                </span>
                                {!modifier.is_active && <Badge variant="muted">Nonaktif</Badge>}
                              </span>
                              {modifier.ingredient_item_id && (
                                <span className="block truncate text-xs text-muted-foreground">
                                  Potong stok {ingredient?.name ?? "(bahan tidak tersedia)"} ×{" "}
                                  {Number(modifier.ingredient_qty).toLocaleString("id-ID", {
                                    maximumFractionDigits: 4,
                                  })}
                                </span>
                              )}
                            </button>
                            <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                              {priceLabel(modifier.price_adjustment)}
                            </span>
                            <RowMenu
                              label={`Aksi ${modifier.name}`}
                              items={[
                                { label: "Ubah", onSelect: () => setModifierForm({ group, modifier }) },
                                {
                                  label: modifier.is_active ? "Nonaktifkan" : "Aktifkan",
                                  onSelect: () => void toggleModifier(group, modifier),
                                },
                              ]}
                            />
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <div className="border-t border-border p-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="w-full rounded-lg text-primary"
                      onClick={() => setModifierForm({ group, modifier: null })}
                      aria-label={`Tambah pilihan ke ${group.name}`}
                    >
                      <Plus className="h-4 w-4" /> Tambah pilihan
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {groupForm && (
        <ModifierGroupDialog
          group={groupForm.group}
          onClose={() => setGroupForm(null)}
          onSaved={() => {
            setGroupForm(null);
            void load();
          }}
        />
      )}
      {modifierForm && (
        <ModifierDialog
          group={modifierForm.group}
          modifier={modifierForm.modifier}
          ingredients={ingredients}
          onClose={() => setModifierForm(null)}
          onSaved={() => {
            setModifierForm(null);
            void load();
          }}
        />
      )}
      <ConfirmDialog
        open={!!pendingDelete}
        title="Hapus grup modifier?"
        description={`"${pendingDelete?.name ?? ""}" tidak akan muncul lagi di ${pendingDelete?._count.item_modifier_groups ?? 0} produk yang memakainya. Riwayat penjualan tetap tersimpan.`}
        confirmLabel="Hapus"
        destructive
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setPendingDelete(null)}
      />
    </Page>
  );
}
