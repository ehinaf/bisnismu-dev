"use client";

import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { useSettingsStore } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import type { BusinessSettings } from "@/lib/types";

type FeatureKey = "enable_tables" | "enable_kasbon" | "enable_bookings" | "enable_loyalty" | "enable_commission" | "low_stock_alert";
type SettingKey = FeatureKey | "kasbon_due_days";

const DUE_DAY_PRESETS = [0, 7, 14, 30, 60, 90];

const FEATURES: Array<{ key: FeatureKey; label: string; hint: string }> = [
  {
    key: "enable_tables",
    label: "Meja & open bill",
    hint: "Untuk warung makan/kafe: denah meja, pesanan per meja, bayar belakangan.",
  },
  {
    key: "enable_kasbon",
    label: "Kasbon pelanggan",
    hint: "Pelanggan boleh berutang sesuai batas kredit, dibayar dicicil.",
  },
  {
    key: "enable_bookings",
    label: "Booking layanan",
    hint: "Jadwalkan layanan, pelanggan, dan staf yang menangani.",
  },
  {
    key: "enable_loyalty",
    label: "Loyalti poin",
    hint: "Pelanggan memperoleh dan dapat menukar poin saat checkout.",
  },
  {
    key: "enable_commission",
    label: "Komisi staf",
    hint: "Hitung komisi dari layanan dan catat pembayaran staf.",
  },
  {
    key: "low_stock_alert",
    label: "Peringatan stok menipis",
    hint: "Tanda jumlah produk menipis/habis di menu Stok.",
  },
];

export function FeaturesCard() {
  const settings = useSettingsStore((s) => s.settings);
  const setSettings = useSettingsStore((s) => s.setSettings);
  const load = useSettingsStore((s) => s.load);
  const [saving, setSaving] = useState<SettingKey | null>(null);

  // Ambil ulang saat halaman dibuka: salinan di store dimuat sekali di layout dan
  // bisa tertinggal (diubah dari perangkat lain, atau server baru diperbarui).
  useEffect(() => {
    void load();
  }, [load]);

  async function save(key: SettingKey, patch: Partial<BusinessSettings>) {
    if (!settings) return;
    const previous = settings;
    // Optimistis: sakelar (dan menu sidebar) langsung berubah, dikembalikan bila gagal.
    setSettings({ ...settings, ...patch });
    setSaving(key);
    try {
      setSettings(await apiClient.patch<BusinessSettings>("/tenant/settings", patch));
    } catch (err) {
      setSettings(previous);
      toast.error(err instanceof ApiError ? err.message : "Gagal menyimpan pengaturan fitur.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <Card id="fitur" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>Fitur</CardTitle>
        <CardDescription>Nyalakan hanya yang dipakai usaha Anda supaya kasir tetap ringkas.</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {!settings ? (
          <SkeletonRegion label="Memuat fitur"><SkeletonRows rows={5} className="border-t border-border" /></SkeletonRegion>
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {FEATURES.map((f) => {
              const id = `feature-${f.key}`;
              const on = settings[f.key];
              return (
                <li key={f.key}>
                  <div className="flex items-center justify-between gap-4 px-4 py-3">
                    <label htmlFor={id} className="min-w-0 cursor-pointer">
                      <span className="block text-sm font-medium">{f.label}</span>
                      <span className="block text-xs text-muted-foreground">{f.hint}</span>
                    </label>
                    <button
                      id={id}
                      type="button"
                      role="switch"
                      aria-checked={on}
                      disabled={saving === f.key}
                      onClick={() => void save(f.key, { [f.key]: !on })}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${
                        on ? "bg-primary" : "bg-muted-foreground/30"
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                          on ? "translate-x-5" : "translate-x-0.5"
                        }`}
                      />
                    </button>
                  </div>
                  {f.key === "enable_kasbon" && on && typeof settings.kasbon_due_days === "number" && (
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-dashed border-border px-4 py-3">
                      <label htmlFor="kasbon-due-days" className="min-w-0">
                        <span className="block text-sm font-medium">Jatuh tempo kasbon</span>
                        <span className="block text-xs text-muted-foreground">
                          Terisi otomatis pada kasbon baru. Kasbon yang sudah ada tidak berubah.
                        </span>
                      </label>
                      <Select
                        id="kasbon-due-days"
                        aria-label="Jatuh tempo kasbon"
                        className="w-48"
                        disabled={saving === "kasbon_due_days"}
                        value={String(settings.kasbon_due_days)}
                        onChange={(e) => void save("kasbon_due_days", { kasbon_due_days: Number(e.target.value) })}
                      >
                        {/* Nilai di luar pilihan baku (diisi lewat API) tetap ditampilkan. */}
                        {[...new Set([...DUE_DAY_PRESETS, settings.kasbon_due_days])]
                          .sort((a, b) => a - b)
                          .map((days) => (
                            <option key={days} value={days}>
                              {days === 0 ? "Tanpa jatuh tempo" : `${days} hari`}
                            </option>
                          ))}
                      </Select>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
