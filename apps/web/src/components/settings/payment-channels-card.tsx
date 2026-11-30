"use client";

import { useEffect, useState } from "react";
import { Plus, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import { Select } from "@/components/ui/select";
import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency, formatPercent } from "@/lib/format";
import { CHANNEL_ICONS, CHANNEL_TYPE_OPTIONS } from "@/lib/payment-channels";
import { parseDecimal } from "@/lib/settings";
import { toast } from "@/lib/stores/toast-store";
import type { PaymentChannel } from "@/lib/types";

interface FormState {
  id: string | null;
  name: string;
  channel_type: string;
  /** Teks apa adanya supaya "0,7" bisa diketik; diurai saat simpan. */
  fee_percentage: string;
  fee_fixed: number;
}

const EMPTY_FORM: FormState = { id: null, name: "", channel_type: "qris", fee_percentage: "", fee_fixed: 0 };
/** Nominal contoh untuk menunjukkan potongan biaya. */
const SAMPLE = 100_000;

const typeLabel = (type: string) => CHANNEL_TYPE_OPTIONS.find((o) => o.value === type)?.label ?? type;
const feeOf = (percent: number, fixed: number) => Math.round((SAMPLE * percent) / 100 + fixed);

function feeSummary(c: PaymentChannel) {
  const parts = [];
  if (Number(c.fee_percentage) > 0) parts.push(formatPercent(c.fee_percentage));
  if (Number(c.fee_fixed) > 0) parts.push(formatCurrency(c.fee_fixed));
  return parts.length > 0 ? `Biaya ${parts.join(" + ")}` : "Tanpa biaya";
}

export function PaymentChannelsCard() {
  const [channels, setChannels] = useState<PaymentChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .get<PaymentChannel[]>("/tenant/payment-channels?all=1")
      .then(setChannels)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat metode pembayaran."))
      .finally(() => setLoading(false));
  }, []);

  // Laci kas, kembalian, dan refund tunai butuh minimal satu metode Tunai aktif (dijaga juga di API).
  const activeCash = channels.filter((c) => c.is_active && c.channel_type === "cash");
  const isLastCash = (c: PaymentChannel) => c.channel_type === "cash" && c.is_active && activeCash.length <= 1;
  const sorted = [...channels].sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.sort_order - b.sort_order);

  function replaceChannel(updated: PaymentChannel) {
    setChannels((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  }

  function openEdit(c: PaymentChannel) {
    setFormError(null);
    setForm({
      id: c.id,
      name: c.name,
      channel_type: c.channel_type,
      fee_percentage: Number(c.fee_percentage) > 0 ? String(Number(c.fee_percentage)).replace(".", ",") : "",
      fee_fixed: Number(c.fee_fixed),
    });
  }

  async function handleSubmit() {
    if (!form) return;
    setFormError(null);
    if (!form.name.trim()) return setFormError("Nama wajib diisi.");
    const percent = parseDecimal(form.fee_percentage, 3);
    if (percent === null) {
      return setFormError("Biaya persen harus angka 0–100, maksimal 3 angka di belakang koma (mis. 0,7).");
    }
    const body = {
      name: form.name.trim(),
      channel_type: form.channel_type,
      fee_percentage: percent,
      fee_fixed: form.fee_fixed,
    };
    setSaving("form");
    try {
      if (form.id) {
        const updated = await apiClient.patch<PaymentChannel>(`/tenant/payment-channels/${form.id}`, body);
        replaceChannel(updated);
        toast.success(`${updated.name} diperbarui.`);
      } else {
        const created = await apiClient.post<PaymentChannel>("/tenant/payment-channels", body);
        setChannels((prev) => [...prev, created]);
        toast.success(`${created.name} ditambahkan ke pilihan pembayaran kasir.`);
      }
      setForm(null);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Gagal menyimpan metode pembayaran.");
    } finally {
      setSaving(null);
    }
  }

  async function toggleActive(c: PaymentChannel) {
    setSaving(c.id);
    try {
      const updated = await apiClient.patch<PaymentChannel>(`/tenant/payment-channels/${c.id}`, {
        is_active: !c.is_active,
      });
      replaceChannel(updated);
      toast.success(
        updated.is_active ? `${updated.name} tampil lagi di kasir.` : `${updated.name} disembunyikan dari kasir.`,
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mengubah status.");
    } finally {
      setSaving(null);
    }
  }

  function menuFor(c: PaymentChannel): RowMenuItem[] {
    return [
      { label: "Ubah", onSelect: () => openEdit(c) },
      ...(isLastCash(c)
        ? []
        : [
            {
              label: c.is_active ? "Sembunyikan dari kasir" : "Tampilkan di kasir",
              onSelect: () => void toggleActive(c),
              destructive: c.is_active,
            },
          ]),
    ];
  }

  const editingLastCash = !!form?.id && channels.some((c) => c.id === form.id && isLastCash(c));
  const percent = form ? parseDecimal(form.fee_percentage, 3) : null;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>Metode Pembayaran</CardTitle>
          <CardDescription className="mt-1.5">
            Pilihan bayar di kasir. Biaya (MDR) dicatat per pembayaran dan mengurangi laba di laporan.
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
        <SkeletonRegion label="Memuat metode pembayaran">
          <SkeletonRows rows={4} leading className="border-t border-border" />
        </SkeletonRegion>
      ) : error ? (
        <p className="mx-4 mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {sorted.map((c) => {
            const Icon = CHANNEL_ICONS[c.channel_type] ?? Wallet;
            return (
              <li
                key={c.id}
                className={
                  c.is_active ? "flex items-center gap-3 px-4 py-3" : "flex items-center gap-3 px-4 py-3 opacity-70"
                }
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <Icon aria-hidden className="h-4 w-4" />
                </span>
                <button
                  type="button"
                  onClick={() => openEdit(c)}
                  className="min-w-0 flex-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {c.name}
                    {!c.is_active && <Badge variant="muted">Tersembunyi</Badge>}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {typeLabel(c.channel_type)} · {feeSummary(c)}
                    {isLastCash(c) && " · wajib aktif untuk laci kas & kembalian"}
                  </span>
                </button>
                <RowMenu label={`Aksi ${c.name}`} disabled={saving === c.id} items={menuFor(c)} />
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.id ? "Ubah metode pembayaran" : "Tambah metode pembayaran"}
      >
        {form && (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmit();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="channel-name">Nama di kasir & struk</Label>
              <Input
                id="channel-name"
                autoFocus
                placeholder="mis. QRIS BCA, GoPay, Transfer BRI"
                maxLength={60}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="channel-type">Jenis</Label>
              <Select
                id="channel-type"
                value={form.channel_type}
                disabled={editingLastCash}
                onChange={(e) => setForm({ ...form, channel_type: e.target.value })}
              >
                {CHANNEL_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
              <p className="text-xs text-muted-foreground">
                {editingLastCash
                  ? "Ini satu-satunya metode Tunai — jenisnya tidak bisa diganti."
                  : form.channel_type === "cash"
                    ? "Jenis Tunai masuk ke laci kas dan bisa memberi kembalian."
                    : "Tidak masuk laci kas; tercatat per metode di laporan."}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="channel-fee-pct">Biaya (%)</Label>
                <Input
                  id="channel-fee-pct"
                  inputMode="decimal"
                  placeholder="0"
                  value={form.fee_percentage}
                  onChange={(e) => setForm({ ...form, fee_percentage: e.target.value.replace(/[^\d.,]/g, "") })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="channel-fee-fixed">Biaya tetap (Rp)</Label>
                <MoneyInput
                  id="channel-fee-fixed"
                  placeholder="0"
                  value={form.fee_fixed}
                  onValueChange={(v) => setForm({ ...form, fee_fixed: v })}
                />
              </div>
            </div>
            <p className="-mt-2 text-xs text-muted-foreground">
              {percent !== null && (percent > 0 || form.fee_fixed > 0)
                ? `Pembayaran ${formatCurrency(SAMPLE)} → biaya ${formatCurrency(feeOf(percent, form.fee_fixed))}, diterima ${formatCurrency(SAMPLE - feeOf(percent, form.fee_fixed))}.`
                : "QRIS usaha mikro: 0% untuk transaksi sampai Rp500.000. Cek tarif dari bank/penyedia Anda."}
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
    </Card>
  );
}
