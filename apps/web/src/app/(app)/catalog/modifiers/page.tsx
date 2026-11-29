"use client";

import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ListChecks, Plus } from "lucide-react";
import { ModifierDialog, type IngredientOption } from "@/components/catalog/modifier-dialog";
import { ModifierGroupDialog } from "@/components/catalog/modifier-group-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { RowMenu } from "@/components/ui/row-menu";
import { apiClient, ApiError } from "@/lib/api-client";
import { getUser } from "@/lib/auth";
import { formatCurrency } from "@/lib/format";
import { toast } from "@/lib/stores/toast-store";
import type { CatalogItem, ItemDetail, ModifierDetail, ModifierGroupDetail } from "@/lib/types";

const MANAGEMENT_ROLES = ["owner", "admin", "manager"];

function ruleLabel(group: ModifierGroupDetail) {
  const need = group.is_required ? "Wajib" : "Opsional";
  if (group.selection_type === "single") return `${need} · pilih satu`;
  const range = group.is_required && group.min_select < group.max_select ? `${group.min_select}–${group.max_select}` : null;
  if (range) return `${need} · pilih ${range}`;
  return group.is_required ? `${need} · pilih ${group.max_select}` : `${need} · maksimal ${group.max_select}`;
}

function priceLabel(value: string) {
  const amount = Number(value);
  if (amount === 0) return "Gratis";
  return `${amount > 0 ? "+" : "−"} ${formatCurrency(Math.abs(amount))}`;
}

export default function ModifiersPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [groups, setGroups] = useState<ModifierGroupDetail[]>([]);
  const [items, setItems] = useState<Array<CatalogItem & ItemDetail>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [groupForm, setGroupForm] = useState<{ group: ModifierGroupDetail | null } | null>(null);
  const [modifierForm, setModifierForm] = useState<{ group: ModifierGroupDetail; modifier: ModifierDetail | null } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ModifierGroupDetail | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const user = getUser();
    if (!user || !MANAGEMENT_ROLES.includes(user.role)) {
      router.replace("/transactions");
      return;
    }
    setReady(true);
  }, [router]);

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
      await apiClient.patch(`/catalog/modifier-groups/${group.id}/modifiers/${modifier.id}`, { is_active: !modifier.is_active });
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

  if (!ready) return null;

  return (
    <Page width="wide">
      <PageHeader
        title="Modifier"
        description="Topping, level pedas, dan pilihan lain. Pasang grup ke produk lewat menu Produk → Ubah."
        backHref="/catalog"
        backLabel="Produk"
        action={
          <Button onClick={() => setGroupForm({ group: null })}>
            <Plus className="h-4 w-4" /> Grup Baru
          </Button>
        }
      />

      {error && <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}

      {loading ? (
        <SkeletonRegion label="Memuat modifier"><SkeletonRows rows={4} className="rounded-lg border border-border bg-card" /></SkeletonRegion>
      ) : groups.length === 0 && !error ? (
        <EmptyState
          icon={ListChecks}
          title="Belum ada grup modifier"
          description="Contoh: grup Level Pedas (pilih satu) atau Topping (boleh lebih dari satu)."
          action={
            <Button size="sm" onClick={() => setGroupForm({ group: null })}>
              <Plus className="h-4 w-4" /> Grup Baru
            </Button>
          }
        />
      ) : (
        groups.map((group) => {
          const activeCount = group.modifiers.filter((m) => m.is_active).length;
          return (
            <Card key={group.id}>
              <CardContent className="p-0">
                <div className="flex items-start gap-3 border-b border-border py-3 pl-4 pr-2">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-semibold">{group.name}</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {ruleLabel(group)} · dipakai {group._count.item_modifier_groups} produk
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setModifierForm({ group, modifier: null })} aria-label={`Tambah pilihan ke ${group.name}`}>
                    <Plus className="h-4 w-4" /> Pilihan
                  </Button>
                  <RowMenu
                    label={`Aksi grup ${group.name}`}
                    items={[
                      { label: "Ubah grup", onSelect: () => setGroupForm({ group }) },
                      { label: "Hapus grup", onSelect: () => setPendingDelete(group), destructive: true },
                    ]}
                  />
                </div>
                {activeCount < group.min_select && (
                  <p className="border-b border-border bg-warning/10 px-4 py-2 text-xs text-warning">
                    Pilihan aktif kurang dari minimal {group.min_select} — produk yang memakai grup ini tidak bisa dijual.
                  </p>
                )}
                {group.modifiers.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-muted-foreground">Belum ada pilihan di grup ini.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {group.modifiers.map((modifier) => {
                      const ingredient = items.find((i) => i.id === modifier.ingredient_item_id);
                      return (
                        <li key={modifier.id} className="flex items-center gap-3 py-1.5 pl-4 pr-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="truncate text-sm">{modifier.name}</p>
                              {!modifier.is_active && <Badge variant="muted">Nonaktif</Badge>}
                            </div>
                            {modifier.ingredient_item_id && (
                              <p className="truncate text-xs text-muted-foreground">
                                Potong stok {ingredient?.name ?? "(bahan tidak tersedia)"} × {Number(modifier.ingredient_qty).toLocaleString("id-ID", { maximumFractionDigits: 4 })}
                              </p>
                            )}
                          </div>
                          <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{priceLabel(modifier.price_adjustment)}</span>
                          <RowMenu
                            label={`Aksi ${modifier.name}`}
                            items={[
                              { label: "Ubah", onSelect: () => setModifierForm({ group, modifier }) },
                              { label: modifier.is_active ? "Nonaktifkan" : "Aktifkan", onSelect: () => void toggleModifier(group, modifier) },
                            ]}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          );
        })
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
