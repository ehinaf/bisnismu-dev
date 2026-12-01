"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { SaveBar, useReportDirty } from "@/components/settings/unsaved";
import { apiClient, ApiError } from "@/lib/api-client";
import { useSettingsStore } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import { applyThemeColor, THEME_COLOR_OPTIONS } from "@/lib/theme-colors";
import { cn } from "@/lib/utils";
import type { BusinessSettings, ThemeColor } from "@/lib/types";

/** Pilihan warna tema usaha (khusus pemilik). Dipilih = langsung terlihat; berlaku setelah disimpan. */
export function ThemeCard() {
  const settings = useSettingsStore((s) => s.settings);
  const setSettings = useSettingsStore((s) => s.setSettings);
  const saved: ThemeColor | null = settings ? (settings.theme_color ?? "blue") : null;
  const [draft, setDraft] = useState<ThemeColor | null>(null);
  const [saving, setSaving] = useState(false);
  const value = draft ?? saved;
  const dirty = draft !== null && draft !== saved;
  useReportDirty("tampilan", dirty);

  // Pratinjau di seluruh aplikasi; batal atau keluar halaman → kembali ke warna tersimpan.
  useEffect(() => {
    if (!dirty || !draft) return;
    applyThemeColor(draft, { remember: false });
    return () => applyThemeColor(useSettingsStore.getState().settings?.theme_color);
  }, [dirty, draft]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || !dirty) return;
    setSaving(true);
    try {
      setSettings(await apiClient.patch<BusinessSettings>("/tenant/settings", { theme_color: draft }));
      setDraft(null);
      toast.success("Warna tema disimpan.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menyimpan warna tema.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <form onSubmit={save}>
        <CardHeader>
          <CardTitle>Warna Tema</CardTitle>
          <CardDescription className="mt-1.5">
            Warna tombol, menu, dan latar untuk semua pengguna usaha ini. Mode terang/gelap tetap diatur tiap
            perangkat.
          </CardDescription>
        </CardHeader>
        {!value ? (
          <SkeletonRegion label="Memuat warna tema">
            <SkeletonRows rows={3} className="border-t border-border" />
          </SkeletonRegion>
        ) : (
          <CardContent className="flex flex-col gap-5">
            <div role="radiogroup" aria-label="Warna tema" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {THEME_COLOR_OPTIONS.map((option) => {
                const selected = option.value === value;
                return (
                  <label
                    key={option.value}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm font-medium transition-colors",
                      "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                      selected ? "border-primary bg-primary/5" : "border-border hover:border-primary/40",
                    )}
                  >
                    <input
                      type="radio"
                      name="theme-color"
                      value={option.value}
                      checked={selected}
                      onChange={() => setDraft(option.value)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
                      style={{ backgroundColor: option.swatch }}
                    >
                      {selected && <Check className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block">{option.label}</span>
                      {option.value === "blue" && (
                        <span className="block text-xs font-normal text-muted-foreground">Bawaan</span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>

            {/* Contoh elemen yang ikut berubah; tidak melakukan apa-apa. */}
            <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/30 p-3">
              <p className="text-xs font-medium text-muted-foreground">Pratinjau</p>
              <div aria-hidden inert className="flex flex-wrap items-center gap-3">
                <Button type="button" size="sm">
                  Bayar Rp 25.000
                </Button>
                <Button type="button" size="sm" variant="outline">
                  Hold Order
                </Button>
                <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                  3 barang
                </span>
                <span className="text-sm font-medium text-primary underline">Lihat laporan</span>
              </div>
            </div>
          </CardContent>
        )}
        <SaveBar dirty={dirty} saving={saving} onReset={() => setDraft(null)} />
      </form>
    </Card>
  );
}
