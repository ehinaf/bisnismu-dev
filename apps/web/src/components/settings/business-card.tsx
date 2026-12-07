"use client";

import { useEffect, useState } from "react";
import { ReceiptPaper } from "@/components/receipt/receipt-paper";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SkeletonFields, SkeletonRegion } from "@/components/ui/skeleton";
import { SaveBar, useReportDirty } from "@/components/settings/unsaved";
import { apiClient, ApiError } from "@/lib/api-client";
import { BUSINESS_TYPES, ROUNDING_OPTIONS, TIME_ZONES, roundTotal } from "@/lib/settings";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { useSettingsStore } from "@/lib/stores/settings-store";
import { LogoField } from "@/components/settings/logo-field";
import { toast } from "@/lib/stores/toast-store";
import type { Business, BusinessSettings, PublicReceipt, RoundingMode } from "@/lib/types";

const TEXTAREA_CLASS =
  "min-h-[4.5rem] w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

interface FormState {
  name: string;
  business_type: string;
  phone: string;
  email: string;
  address: string;
  timezone: string;
  receipt_header: string;
  receipt_footer: string;
  rounding: RoundingMode;
}

const toForm = (business: Business, settings: BusinessSettings): FormState => ({
  name: business.name,
  business_type: business.business_type ?? "",
  phone: business.phone ?? "",
  email: business.email ?? "",
  address: business.address ?? "",
  timezone: business.timezone,
  receipt_header: settings.receipt_header ?? "",
  receipt_footer: settings.receipt_footer ?? "",
  rounding: settings.rounding,
});

/** Total contoh yang bukan kelipatan Rp100, supaya efek pembulatan terlihat. */
const SAMPLE_LINES = [
  { name: "Contoh produk", quantity: 2, price: 12_350 },
  { name: "Contoh layanan", quantity: 1, price: 23_725 },
];

export function BusinessCard() {
  const settings = useSettingsStore((s) => s.settings);
  const setSettings = useSettingsStore((s) => s.setSettings);
  const outlet = useActiveOutlet();
  const [business, setBusiness] = useState<Business | null>(null);
  const [saved, setSaved] = useState<FormState | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiClient
      .get<Business>("/tenant/business")
      .then(setBusiness)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat data usaha."));
  }, []);

  useEffect(() => {
    if (business && settings && !saved) {
      const initial = toForm(business, settings);
      setSaved(initial);
      setForm(initial);
    }
  }, [business, settings, saved]);

  const dirty = !!form && !!saved && JSON.stringify(form) !== JSON.stringify(saved);
  useReportDirty("usaha", dirty);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => (current ? { ...current, [key]: value } : current));

  async function handleSave() {
    if (!form || !saved) return;
    setError(null);
    if (!form.name.trim()) return setError("Nama usaha wajib diisi.");
    const businessPatch = {
      ...(form.name.trim() !== saved.name ? { name: form.name.trim() } : {}),
      ...(form.business_type !== saved.business_type ? { business_type: form.business_type } : {}),
      ...(form.phone.trim() !== saved.phone ? { phone: form.phone.trim() } : {}),
      ...(form.email.trim() !== saved.email ? { email: form.email.trim() } : {}),
      ...(form.address.trim() !== saved.address ? { address: form.address.trim() } : {}),
      ...(form.timezone !== saved.timezone ? { timezone: form.timezone } : {}),
    };
    const settingsPatch = {
      ...(form.receipt_header.trim() !== saved.receipt_header ? { receipt_header: form.receipt_header.trim() } : {}),
      ...(form.receipt_footer.trim() !== saved.receipt_footer ? { receipt_footer: form.receipt_footer.trim() } : {}),
      ...(form.rounding !== saved.rounding ? { rounding: form.rounding } : {}),
    };
    setSaving(true);
    try {
      const [nextBusiness, nextSettings] = await Promise.all([
        Object.keys(businessPatch).length
          ? apiClient.patch<Business>("/tenant/business", businessPatch)
          : Promise.resolve(business!),
        Object.keys(settingsPatch).length
          ? apiClient.patch<BusinessSettings>("/tenant/settings", settingsPatch)
          : Promise.resolve(settings!),
      ]);
      setBusiness(nextBusiness);
      setSettings(nextSettings);
      const next = toForm(nextBusiness, nextSettings);
      setSaved(next);
      setForm(next);
      toast.success("Data usaha & struk disimpan.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  if (!form || !saved) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Usaha & Struk</CardTitle>
        </CardHeader>
        <CardContent>
          {error ? (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
          ) : (
            <SkeletonRegion label="Memuat data usaha">
              <SkeletonFields count={6} columns={2} />
            </SkeletonRegion>
          )}
        </CardContent>
      </Card>
    );
  }

  const zoneKnown = TIME_ZONES.some((z) => z.value === form.timezone);
  const typeKnown = !form.business_type || BUSINESS_TYPES.some((t) => t.value === form.business_type);
  const subtotal = SAMPLE_LINES.reduce((sum, line) => sum + line.quantity * line.price, 0);
  const total = roundTotal(subtotal, form.rounding);
  const preview: PublicReceipt = {
    business_name: form.name.trim() || "Nama usaha",
    receipt_header: form.receipt_header.trim() || null,
    receipt_footer: form.receipt_footer.trim() || null,
    outlet: { name: outlet?.name ?? "Outlet", address: outlet?.address ?? null, phone: outlet?.phone ?? null },
    transaction_number: "TRX-CONTOH-0001",
    transaction_type: "sale",
    status: "completed",
    date: new Date().toISOString(),
    reference_number: null,
    items: SAMPLE_LINES.map((line) => ({
      name: line.name,
      variant: null,
      modifiers: [],
      quantity: String(line.quantity),
      unit_price: String(line.price),
      subtotal: String(line.quantity * line.price),
    })),
    subtotal: String(subtotal),
    discounts: [],
    discount_total: "0",
    tax_total: "0",
    service_charge_total: "0",
    delivery_fee: "0",
    rounding_adjustment: String(total - subtotal),
    total: String(total),
    change_due: "0",
    payments: [{ method: "Tunai", amount: String(total) }],
  };

  return (
    <Card>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) void handleSave();
        }}
      >
        <CardHeader>
          <CardTitle>Usaha & Struk</CardTitle>
          <CardDescription>Profil usaha dan isi struk yang diterima pelanggan.</CardDescription>
        </CardHeader>

        <fieldset className="flex flex-col gap-4 border-t border-border px-4 py-4">
          <legend className="sr-only">Profil usaha</legend>
          <p aria-hidden className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Profil usaha
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="business-name">Nama usaha</Label>
              <Input
                id="business-name"
                maxLength={150}
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                aria-describedby="business-name-hint"
              />
              <p id="business-name-hint" className="text-xs text-muted-foreground">
                Tampil paling atas di struk.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="business-type">Jenis usaha</Label>
              <Select
                id="business-type"
                value={form.business_type}
                onChange={(e) => set("business_type", e.target.value)}
              >
                <option value="">Belum dipilih</option>
                {!typeKnown && <option value={form.business_type}>{form.business_type}</option>}
                {BUSINESS_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="business-phone">Telepon usaha</Label>
              <Input
                id="business-phone"
                type="tel"
                maxLength={30}
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="business-email">Email usaha</Label>
              <Input
                id="business-email"
                type="email"
                maxLength={150}
                placeholder="Opsional — tampil di kop faktur"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="business-address">Alamat usaha</Label>
              <Input id="business-address" value={form.address} onChange={(e) => set("address", e.target.value)} />
            </div>
          </div>
          <LogoField />
          <p className="-mt-2 text-xs text-muted-foreground">
            Alamat & telepon di struk diambil dari data outlet; di faktur A4 dipakai data usaha di atas.
          </p>

          <div className="flex flex-col gap-2">
            <span id="timezone-label" className="text-sm font-medium leading-none">
              Zona waktu
            </span>
            {zoneKnown ? (
              <ChoiceCards
                name="timezone"
                label="Zona waktu"
                value={form.timezone}
                onChange={(value) => set("timezone", value)}
                options={TIME_ZONES}
                className="sm:grid-cols-3"
              />
            ) : (
              <Select
                aria-labelledby="timezone-label"
                value={form.timezone}
                onChange={(e) => set("timezone", e.target.value)}
              >
                <option value={form.timezone}>{form.timezone}</option>
                {TIME_ZONES.map((z) => (
                  <option key={z.value} value={z.value}>
                    {z.label} — {z.hint}
                  </option>
                ))}
              </Select>
            )}
            <p className={form.timezone !== saved.timezone ? "text-xs text-warning" : "text-xs text-muted-foreground"}>
              {form.timezone !== saved.timezone
                ? "Batas hari laporan, tanggal di nomor struk, dan jadwal promo ikut bergeser mulai disimpan. Transaksi lama tidak berubah."
                : "Menentukan batas hari di laporan, tanggal di nomor struk, dan jadwal promo."}
            </p>
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-4 border-t border-border px-4 py-4">
          <legend className="sr-only">Struk</legend>
          <p aria-hidden className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Struk
          </p>
          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_19rem]">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="receipt-header">Teks atas struk</Label>
                <textarea
                  id="receipt-header"
                  className={TEXTAREA_CLASS}
                  maxLength={500}
                  placeholder="mis. Buka 07.00–21.00 · IG @warungku"
                  value={form.receipt_header}
                  onChange={(e) => set("receipt_header", e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Di bawah nama & alamat outlet, mis. jam buka atau media sosial.
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="receipt-footer">Teks bawah struk</Label>
                <textarea
                  id="receipt-footer"
                  className={TEXTAREA_CLASS}
                  maxLength={500}
                  placeholder="Terima kasih atas kunjungan Anda"
                  value={form.receipt_footer}
                  onChange={(e) => set("receipt_footer", e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Paling bawah struk, mis. ucapan terima kasih atau syarat garansi.
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="rounding">Pembulatan total</Label>
                <Select
                  id="rounding"
                  value={form.rounding}
                  onChange={(e) => set("rounding", e.target.value as RoundingMode)}
                >
                  {ROUNDING_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
                <p className="text-xs text-muted-foreground">
                  Berlaku untuk transaksi berikutnya; selisihnya tampil di struk sebagai “Pembulatan”.
                </p>
              </div>
            </div>

            <section aria-labelledby="receipt-preview-title" className="flex flex-col gap-2 xl:sticky xl:top-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 id="receipt-preview-title" className="text-sm font-medium">
                  Pratinjau struk
                </h3>
                <span className="text-xs text-muted-foreground">Angka hanya contoh</span>
              </div>
              <ReceiptPaper receipt={preview} className="mx-auto w-full max-w-sm rounded-xl bg-muted/30 xl:max-w-none" />
            </section>
          </div>
          {error && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
        </fieldset>

        <SaveBar
          dirty={dirty}
          saving={saving}
          onReset={() => {
            setForm(saved);
            setError(null);
          }}
        />
      </form>
    </Card>
  );
}
