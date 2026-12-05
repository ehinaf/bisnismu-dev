"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import type { SectionId } from "@/components/settings/unsaved";
import { apiClient, ApiError } from "@/lib/api-client";
import { useSettingsStore } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import type { BusinessSettings } from "@/lib/types";

type FeatureKey =
  | "enable_tables"
  | "enable_preorders"
  | "enable_kasbon"
  | "enable_bookings"
  | "enable_loyalty"
  | "enable_commission"
  | "low_stock_alert";
type SettingKey = FeatureKey | "kasbon_due_days";

const DUE_DAY_PRESETS = [0, 7, 14, 30, 60, 90];

interface Feature {
  key: FeatureKey;
  label: string;
  hint: string;
  /** Tempat mengatur/memakai fitur ini setelah dinyalakan. */
  manage?: { label: string; href?: string; section?: SectionId };
}

const GROUPS: Array<{ title: string; features: Feature[] }> = [
  {
    title: "Penjualan",
    features: [
      {
        key: "enable_tables",
        label: "Meja & open bill",
        hint: "Untuk warung makan/kafe: denah meja, pesanan per meja, bayar belakangan.",
        manage: { label: "Atur meja", href: "/tables" },
      },
      {
        key: "enable_preorders",
        label: "Pesanan (pre-order)",
        hint: "Untuk catering & kue pesanan: catat pesanan jauh hari, terima DP, lunasi saat diantar.",
        manage: { label: "Buka pesanan", href: "/preorders" },
      },
    ],
  },
  {
    title: "Pelanggan",
    features: [
      {
        key: "enable_kasbon",
        label: "Kasbon pelanggan",
        hint: "Pelanggan boleh berutang sesuai batas kredit, dibayar dicicil.",
        manage: { label: "Lihat pelanggan", href: "/customers" },
      },
      {
        key: "enable_loyalty",
        label: "Loyalti poin",
        hint: "Pelanggan memperoleh dan dapat menukar poin saat checkout.",
        manage: { label: "Atur program poin", section: "loyalti" },
      },
    ],
  },
  {
    title: "Layanan & staf",
    features: [
      {
        key: "enable_bookings",
        label: "Booking layanan",
        hint: "Jadwalkan layanan, pelanggan, dan staf yang menangani.",
        manage: { label: "Buka booking", href: "/bookings" },
      },
      {
        key: "enable_commission",
        label: "Komisi staf",
        hint: "Komisi diatur per produk jasa; staf pengerja dipilih saat transaksi.",
        manage: { label: "Atur di produk", href: "/catalog" },
      },
    ],
  },
  {
    title: "Stok",
    features: [
      {
        key: "low_stock_alert",
        label: "Peringatan stok menipis",
        hint: "Tanda jumlah produk menipis/habis di menu Stok.",
        manage: { label: "Buka stok", href: "/stock" },
      },
    ],
  },
];

const MANAGE_CLASS =
  "inline-flex items-center gap-0.5 rounded-md text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function FeaturesCard({ onOpenSection }: { onOpenSection: (section: SectionId) => void }) {
  const settings = useSettingsStore((s) => s.settings);
  const setSettings = useSettingsStore((s) => s.setSettings);
  const load = useSettingsStore((s) => s.load);
  const [saving, setSaving] = useState<SettingKey | null>(null);

  // Ambil ulang saat halaman dibuka: salinan di store dimuat sekali di layout dan
  // bisa tertinggal (diubah dari perangkat lain, atau server baru diperbarui).
  useEffect(() => {
    void load();
  }, [load]);

  async function save(key: SettingKey, patch: Partial<BusinessSettings>, label: string) {
    if (!settings) return;
    const previous = settings;
    // Optimistis: sakelar (dan menu sidebar) langsung berubah, dikembalikan bila gagal.
    setSettings({ ...settings, ...patch });
    setSaving(key);
    try {
      setSettings(await apiClient.patch<BusinessSettings>("/tenant/settings", patch));
      toast.success(label);
    } catch (err) {
      setSettings(previous);
      toast.error(err instanceof ApiError ? err.message : "Gagal menyimpan pengaturan fitur.");
    } finally {
      setSaving(null);
    }
  }

  const activeCount = settings ? GROUPS.flatMap((g) => g.features).filter((f) => settings[f.key]).length : 0;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>Fitur</CardTitle>
          <CardDescription className="mt-1.5">
            Nyalakan hanya yang dipakai usaha Anda supaya kasir tetap ringkas. Perubahan langsung tersimpan.
          </CardDescription>
        </div>
        {settings && (
          <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
            {activeCount} aktif
          </span>
        )}
      </CardHeader>
      {!settings ? (
        <SkeletonRegion label="Memuat fitur">
          <SkeletonRows rows={6} className="border-t border-border" />
        </SkeletonRegion>
      ) : (
        GROUPS.map((group) => (
          <section key={group.title} aria-label={group.title} className="border-t border-border">
            <h4 className="bg-muted/40 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {group.title}
            </h4>
            <ul className="divide-y divide-border border-t border-border">
              {group.features.map((f) => {
                const id = `feature-${f.key}`;
                const on = settings[f.key];
                return (
                  <li key={f.key}>
                    <div className="flex items-center justify-between gap-4 px-4 py-3">
                      <div className="min-w-0">
                        <label htmlFor={id} className="block cursor-pointer text-sm font-medium">
                          {f.label}
                        </label>
                        <p className="text-xs text-muted-foreground">{f.hint}</p>
                        {on && f.manage && (
                          <p className="mt-1">
                            {f.manage.href ? (
                              <Link href={f.manage.href} className={MANAGE_CLASS}>
                                {f.manage.label}
                                <ChevronRight aria-hidden className="h-3.5 w-3.5" />
                              </Link>
                            ) : (
                              <button
                                type="button"
                                onClick={() => f.manage?.section && onOpenSection(f.manage.section)}
                                className={MANAGE_CLASS}
                              >
                                {f.manage.label}
                                <ChevronRight aria-hidden className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </p>
                        )}
                      </div>
                      <button
                        id={id}
                        type="button"
                        role="switch"
                        aria-checked={on}
                        disabled={saving === f.key}
                        onClick={() =>
                          void save(f.key, { [f.key]: !on }, `${f.label} ${on ? "dimatikan" : "dinyalakan"}.`)
                        }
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
                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-dashed border-border px-4 py-3 sm:pl-8">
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
                          onChange={(e) =>
                            void save(
                              "kasbon_due_days",
                              { kasbon_due_days: Number(e.target.value) },
                              "Jatuh tempo kasbon disimpan.",
                            )
                          }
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
          </section>
        ))
      )}
    </Card>
  );
}
