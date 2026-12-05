"use client";

import { useEffect, useState } from "react";
import { Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { SkeletonFields, SkeletonRegion } from "@/components/ui/skeleton";
import { SaveBar, useReportDirty, type SectionId } from "@/components/settings/unsaved";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { useSettingsStore } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import type { BusinessSettings, LoyaltyProgram } from "@/lib/types";

interface FormState {
  points_per_amount: number;
  point_value: number;
  min_redeem_points: number;
}

/** Nilai awal yang disarankan bila program belum pernah disimpan. */
const DEFAULTS: FormState = { points_per_amount: 10_000, point_value: 100, min_redeem_points: 10 };
const SAMPLE_SPEND = 100_000;

export function LoyaltyProgramCard({ onOpenSection }: { onOpenSection: (section: SectionId) => void }) {
  const settings = useSettingsStore((s) => s.settings);
  const setSettings = useSettingsStore((s) => s.setSettings);
  /** null = belum pernah disimpan. */
  const [saved, setSaved] = useState<FormState | null>(null);
  const [form, setForm] = useState<FormState>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .get<LoyaltyProgram | null>("/customers/loyalty-program")
      .then((result) => {
        if (!result) return;
        const loaded = {
          points_per_amount: Number(result.points_per_amount),
          point_value: Number(result.point_value),
          min_redeem_points: result.min_redeem_points,
        };
        setSaved(loaded);
        setForm(loaded);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat program loyalti."))
      .finally(() => setLoading(false));
  }, []);

  const dirty = !loading && (!saved || JSON.stringify(form) !== JSON.stringify(saved));
  useReportDirty("loyalti", !loading && !!saved && dirty);
  const valid = form.points_per_amount > 0 && form.point_value > 0 && form.min_redeem_points >= 1;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await apiClient.patch<LoyaltyProgram>("/customers/loyalty-program", form);
      setSaved(form);
      toast.success("Program loyalti disimpan.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan program loyalti.");
    } finally {
      setSaving(false);
    }
  }

  async function enable() {
    setEnabling(true);
    try {
      setSettings(await apiClient.patch<BusinessSettings>("/tenant/settings", { enable_loyalty: true }));
      toast.success("Loyalti poin dinyalakan — pelanggan mulai mendapat poin.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menyalakan loyalti.");
    } finally {
      setEnabling(false);
    }
  }

  // Simulasi sama dengan server: poin = total ÷ belanja per poin, dibulatkan ke bawah.
  const earned = form.points_per_amount > 0 ? Math.floor(SAMPLE_SPEND / form.points_per_amount) : 0;
  const earnedValue = earned * form.point_value;
  const minValue = form.min_redeem_points * form.point_value;
  const spendForMin = form.min_redeem_points * form.points_per_amount;
  const cashback = (earnedValue / SAMPLE_SPEND) * 100;

  return (
    <Card className="overflow-hidden">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving && valid) void save();
        }}
      >
        <CardHeader>
          <CardTitle>Program Loyalti</CardTitle>
          <CardDescription>
            Atur berapa belanja untuk 1 poin dan nilai rupiahnya saat ditukar sebagai diskon.
          </CardDescription>
        </CardHeader>

        {settings && !settings.enable_loyalty && (
          <div className="mx-4 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/50 px-4 py-3">
            <p className="flex min-w-0 items-start gap-2 text-sm">
              <Gift aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <span>
                Loyalti poin sedang mati — pelanggan belum mendapat atau menukar poin.{" "}
                <button
                  type="button"
                  onClick={() => onOpenSection("fitur")}
                  className="font-medium text-primary hover:underline"
                >
                  Lihat semua fitur
                </button>
              </span>
            </p>
            <Button type="button" size="sm" disabled={enabling} onClick={() => void enable()}>
              {enabling ? "Menyalakan..." : "Nyalakan loyalti"}
            </Button>
          </div>
        )}

        {loading ? (
          <SkeletonRegion label="Memuat program loyalti" className="px-4 pb-4">
            <SkeletonFields count={3} columns={3} />
          </SkeletonRegion>
        ) : (
          <div className="grid gap-4 border-t border-border p-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="loyalty-earn">Belanja untuk 1 poin (Rp)</Label>
                <MoneyInput
                  id="loyalty-earn"
                  value={form.points_per_amount}
                  onValueChange={(v) => setForm({ ...form, points_per_amount: v })}
                  aria-describedby="loyalty-earn-hint"
                />
                <p id="loyalty-earn-hint" className="text-xs text-muted-foreground">
                  Dihitung dari total yang dibayar; sisa di bawah kelipatan ini tidak menjadi poin.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="loyalty-value">Nilai 1 poin (Rp)</Label>
                  <MoneyInput
                    id="loyalty-value"
                    value={form.point_value}
                    onValueChange={(v) => setForm({ ...form, point_value: v })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="loyalty-min">Minimal poin ditukar</Label>
                  <Input
                    id="loyalty-min"
                    inputMode="numeric"
                    value={form.min_redeem_points ? String(form.min_redeem_points) : ""}
                    onChange={(e) =>
                      setForm({ ...form, min_redeem_points: Number(e.target.value.replace(/\D/g, "").slice(0, 7)) })
                    }
                  />
                </div>
              </div>
              {!valid && <p className="text-xs text-destructive">Semua isian harus lebih dari 0.</p>}
              {error && (
                <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>

            <section aria-labelledby="loyalty-sim-title" className="rounded-xl bg-muted/50 p-4 text-sm">
              <h3 id="loyalty-sim-title" className="font-semibold">
                Simulasi
              </h3>
              {valid ? (
                <ul className="mt-2 flex flex-col gap-2 text-muted-foreground">
                  <li>
                    Belanja <span className="font-medium text-foreground">{formatCurrency(SAMPLE_SPEND)}</span> → dapat{" "}
                    <span className="font-medium text-foreground">{earned.toLocaleString("id-ID")} poin</span> senilai{" "}
                    <span className="font-medium text-foreground">{formatCurrency(earnedValue)}</span>
                    {earnedValue > 0 && ` (kembali ${cashback.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%)`}
                    .
                  </li>
                  <li>
                    Poin baru bisa ditukar setelah terkumpul{" "}
                    <span className="font-medium text-foreground">
                      {form.min_redeem_points.toLocaleString("id-ID")} poin
                    </span>{" "}
                    — potongan {formatCurrency(minValue)}, kira-kira setelah belanja {formatCurrency(spendForMin)}.
                  </li>
                  {cashback > 10 && (
                    <li className="text-warning">Lebih dari 10% kembali ke pelanggan — pastikan margin Anda cukup.</li>
                  )}
                </ul>
              ) : (
                <p className="mt-2 text-muted-foreground">Isi semua angka untuk melihat simulasi.</p>
              )}
            </section>
          </div>
        )}

        {!loading && (
          <SaveBar
            dirty={dirty}
            saving={saving}
            disabled={!valid}
            saveLabel={saved ? "Simpan" : "Simpan program"}
            onReset={() => {
              setForm(saved ?? DEFAULTS);
              setError(null);
            }}
          />
        )}
      </form>
    </Card>
  );
}
