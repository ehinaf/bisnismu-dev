"use client";

import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiClient, ApiError } from "@/lib/api-client";
import { toast } from "@/lib/stores/toast-store";
import type { ModifierGroupDetail } from "@/lib/types";

// Pasang/lepas grup modifier pada satu produk — tersimpan langsung, seperti varian.
export function ItemModifiersSection({ itemId, onCountChange }: { itemId: string; onCountChange?: (count: number) => void }) {
  const [groups, setGroups] = useState<ModifierGroupDetail[] | null>(null);
  const [attached, setAttached] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [all, links] = await Promise.all([
        apiClient.get<ModifierGroupDetail[]>("/catalog/modifier-groups"),
        apiClient.get<Array<{ modifier_group_id: string }>>(`/catalog/items/${itemId}/modifier-groups`),
      ]);
      setGroups(all);
      setAttached(links.map((l) => l.modifier_group_id));
      onCountChange?.(links.length);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat modifier.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- callback inline dari induk
  }, [itemId]);

  useEffect(() => {
    setGroups(null);
    void load();
    // "Kelola grup" dibuka di tab baru — muat ulang saat pengguna kembali ke tab ini.
    const refresh = () => void load();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [load]);

  async function toggle(group: ModifierGroupDetail, on: boolean) {
    setBusyId(group.id);
    try {
      const path = `/catalog/items/${itemId}/modifier-groups/${group.id}`;
      if (on) await apiClient.post(path, {});
      else await apiClient.delete(path);
      toast.success(on ? `${group.name} dipasang.` : `${group.name} dilepas.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mengubah modifier produk.");
    } finally {
      await load();
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs text-muted-foreground">Centang grup pilihan yang ditanyakan kasir saat menjual produk ini. Tersimpan langsung.</p>
        <Link href="/catalog/modifiers" target="_blank" rel="noopener" className="shrink-0 text-sm font-medium text-primary hover:underline">
          Kelola grup
        </Link>
      </div>
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : groups === null ? (
        <SkeletonRegion label="Memuat modifier"><SkeletonRows rows={2} trailing={false} className="rounded-lg border border-border bg-card" /></SkeletonRegion>
      ) : groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Belum ada grup pilihan. Buat dulu di{" "}
          <Link href="/catalog/modifiers" target="_blank" rel="noopener" className="font-medium text-primary hover:underline">
            Kelola grup
          </Link>
          , mis. &quot;Level Gula&quot; atau &quot;Topping&quot;.
        </p>
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border">
          {groups.map((group) => (
            <label key={group.id} className="flex cursor-pointer items-center gap-3 px-3 py-2">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={attached.includes(group.id)}
                disabled={busyId !== null}
                onChange={(e) => void toggle(group, e.target.checked)}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{group.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {group.is_required ? "Wajib" : "Opsional"} ·{" "}
                  {group.modifiers.filter((m) => m.is_active).map((m) => m.name).join(", ") || "belum ada pilihan aktif"}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
