"use client";

import { useEffect, useState } from "react";
import { Percent, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { RowMenu } from "@/components/ui/row-menu";
import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency, formatPercent } from "@/lib/format";
import { parseDecimal } from "@/lib/settings";
import { toast } from "@/lib/stores/toast-store";
import type { Tax, TaxKind } from "@/lib/types";

const KIND_LABEL: Record<TaxKind, string> = { tax: "Pajak", service_charge: "Service charge" };
const KIND_OPTIONS: Array<{ value: TaxKind; label: string; hint: string }> = [
  { value: "tax", label: "Pajak", hint: "PPN, PB1 — tampil di struk sebagai Pajak" },
  { value: "service_charge", label: "Service charge", hint: "Biaya layanan — tampil terpisah di struk" },
];

/** Subtotal contoh untuk ilustrasi hitungan. */
const SAMPLE = 100_000;
/** Sama dengan roundMoney() di API: dibulatkan ke rupiah. */
const amountOf = (rate: number | string) => Math.round((SAMPLE * Number(rate)) / 100);

interface FormState {
  id: string | null;
  name: string;
  /** Teks apa adanya supaya "11" atau "2,5" bisa diketik; diurai saat simpan. */
  rate: string;
  tax_kind: TaxKind;
}

const EMPTY_FORM: FormState = { id: null, name: "", rate: "", tax_kind: "tax" };

// Semua pajak/service charge AKTIF dikenakan atas subtotal setiap transaksi.
export function TaxesCard() {
  const [taxes, setTaxes] = useState<Tax[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .get<Tax[]>("/tenant/taxes?all=1")
      .then(setTaxes)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat pajak."))
      .finally(() => setLoading(false));
  }, []);

  function replaceTax(updated: Tax) {
    setTaxes((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  }

  function openEdit(t: Tax) {
    setFormError(null);
    setForm({ id: t.id, name: t.name, rate: String(Number(t.rate)).replace(".", ","), tax_kind: t.tax_kind });
  }

  async function handleSubmit() {
    if (!form) return;
    setFormError(null);
    if (!form.name.trim()) return setFormError("Nama wajib diisi.");
    const rate = form.rate.trim() ? parseDecimal(form.rate, 2) : null;
    if (rate === null || rate <= 0) {
      return setFormError(
        "Tarif harus angka lebih dari 0 sampai 100, maksimal 2 angka di belakang koma (mis. 11 atau 2,5).",
      );
    }
    const body = { name: form.name.trim(), rate, tax_kind: form.tax_kind };
    setSaving("form");
    try {
      if (form.id) {
        replaceTax(await apiClient.patch<Tax>(`/tenant/taxes/${form.id}`, body));
        toast.success(`${body.name} diperbarui — berlaku untuk transaksi berikutnya.`);
      } else {
        const created = await apiClient.post<Tax>("/tenant/taxes", body);
        setTaxes((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        toast.success(`${created.name} aktif — dikenakan di setiap transaksi berikutnya.`);
      }
      setForm(null);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Gagal menyimpan pajak.");
    } finally {
      setSaving(null);
    }
  }

  async function toggleActive(t: Tax) {
    setSaving(t.id);
    try {
      const updated = await apiClient.patch<Tax>(`/tenant/taxes/${t.id}`, { is_active: !t.is_active });
      replaceTax(updated);
      toast.success(updated.is_active ? `${updated.name} dikenakan lagi.` : `${updated.name} tidak dikenakan lagi.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mengubah status.");
    } finally {
      setSaving(null);
    }
  }

  const active = taxes.filter((t) => t.is_active);
  const total = SAMPLE + active.reduce((sum, t) => sum + amountOf(t.rate), 0);
  const formRate = form ? parseDecimal(form.rate, 2) : null;

  return (
    <div className="grid grid-cols-1 items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_21rem]">
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle>Pajak & Service Charge</CardTitle>
            <CardDescription className="mt-1.5">
              Semua yang aktif dikenakan atas subtotal setiap transaksi (di luar harga produk).
            </CardDescription>
          </div>
          <Button
            size="sm"
            className="shrink-0"
            onClick={() => {
              setFormError(null);
              setForm(EMPTY_FORM);
            }}
          >
            <Plus className="h-4 w-4" /> Tambah
          </Button>
        </CardHeader>
        {loading ? (
          <SkeletonRegion label="Memuat pajak">
            <SkeletonRows rows={2} className="border-t border-border" />
          </SkeletonRegion>
        ) : error ? (
          <p className="mx-4 mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
        ) : taxes.length === 0 ? (
          <div className="flex flex-col items-center gap-2 border-t border-border px-4 py-8 text-center">
            <Percent aria-hidden className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-medium">Belum ada pajak</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Harga di kasir dibayar apa adanya. Tambahkan PPN, PB1, atau service charge bila usaha Anda memungutnya.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {taxes.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                <button
                  type="button"
                  onClick={() => openEdit(t)}
                  className="min-w-0 flex-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {t.name}
                    {!t.is_active && <Badge variant="muted">Tidak dikenakan</Badge>}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {KIND_LABEL[t.tax_kind]} · {formatPercent(t.rate)}
                  </span>
                </button>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{formatPercent(t.rate)}</span>
                <RowMenu
                  label={`Aksi ${t.name}`}
                  disabled={saving === t.id}
                  items={[
                    { label: "Ubah", onSelect: () => openEdit(t) },
                    {
                      label: t.is_active ? "Berhenti kenakan" : "Kenakan lagi",
                      onSelect: () => void toggleActive(t),
                      destructive: t.is_active,
                    },
                  ]}
                />
              </li>
            ))}
          </ul>
        )}
      </Card>

      {!loading && !error && (
        <section
          aria-labelledby="tax-example-title"
          className="rounded-lg border border-border bg-card p-4 2xl:sticky 2xl:top-4"
        >
          <h3 id="tax-example-title" className="text-sm font-semibold">
            Contoh hitungan
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Belanja {formatCurrency(SAMPLE)} dengan pajak yang aktif sekarang.
          </p>
          <dl className="mt-3 flex flex-col gap-1.5 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="tabular-nums">{formatCurrency(SAMPLE)}</dd>
            </div>
            {active.map((t) => (
              <div key={t.id} className="flex justify-between gap-3">
                <dt className="min-w-0 truncate text-muted-foreground">
                  {t.name} ({formatPercent(t.rate)})
                </dt>
                <dd className="tabular-nums">{formatCurrency(amountOf(t.rate))}</dd>
              </div>
            ))}
            <div className="mt-1 flex justify-between gap-3 border-t border-border pt-2 font-semibold">
              <dt>Dibayar pelanggan</dt>
              <dd className="tabular-nums">{formatCurrency(total)}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            Tiap tarif dihitung dari subtotal setelah diskon, tidak bertumpuk. Pembulatan total diatur di Usaha & Struk.
          </p>
        </section>
      )}

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.id ? "Ubah pajak" : "Tambah pajak"}>
        {form && (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmit();
            }}
          >
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium leading-none">Jenis</span>
              <ChoiceCards
                name="tax-kind"
                label="Jenis"
                value={form.tax_kind}
                onChange={(tax_kind) => setForm({ ...form, tax_kind })}
                options={KIND_OPTIONS}
              />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tax-name">Nama di struk</Label>
                <Input
                  id="tax-name"
                  autoFocus
                  maxLength={100}
                  placeholder={form.tax_kind === "tax" ? "mis. PPN, PB1" : "mis. Service"}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tax-rate">Tarif (%)</Label>
                <Input
                  id="tax-rate"
                  inputMode="decimal"
                  placeholder="11"
                  value={form.rate}
                  onChange={(e) => setForm({ ...form, rate: e.target.value.replace(/[^\d.,]/g, "") })}
                />
              </div>
            </div>
            <p className="-mt-2 text-xs text-muted-foreground">
              {formRate && formRate > 0
                ? `Belanja ${formatCurrency(SAMPLE)} → ${KIND_LABEL[form.tax_kind].toLowerCase()} ${formatCurrency(amountOf(formRate))}.`
                : "Contoh: PPN 11, PB1 10, service charge 5."}
            </p>
            {formError && (
              <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {formError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setForm(null)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving === "form"}>
                {saving === "form" ? "Menyimpan..." : "Simpan"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
