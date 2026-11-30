"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { apiClient, ApiError } from "@/lib/api-client";
import { phoneKey } from "@/lib/customers";
import { todayIso } from "@/lib/dates";
import { toast } from "@/lib/stores/toast-store";
import type { Customer } from "@/lib/types";

const optional = <span className="font-normal text-muted-foreground">(opsional)</span>;

export function CustomerFormModal({
  customer,
  onSaved,
  onClose,
}: {
  /** null = pelanggan baru. */
  customer: Customer | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState({
    name: customer?.name ?? "",
    phone: customer?.phone ?? "",
    email: customer?.email ?? "",
    address: customer?.address ?? "",
    birthday: customer?.birthday?.slice(0, 10) ?? "",
    notes: customer?.notes ?? "",
    credit_limit: Number(customer?.credit_limit ?? 0),
  });
  const [others, setOthers] = useState<Customer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Hanya untuk peringatan nomor ganda — gagal memuat tidak menghalangi simpan.
  useEffect(() => {
    apiClient
      .get<Customer[]>("/customers")
      .then(setOthers)
      .catch(() => setOthers([]));
  }, []);

  const key = phoneKey(form.phone);
  const duplicate =
    key.length >= 8 ? others.find((c) => c.id !== customer?.id && phoneKey(c.phone) === key) : undefined;

  const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  async function handleSubmit() {
    setError(null);
    if (!form.name.trim() && !form.phone.trim()) return setError("Isi minimal nama atau nomor telepon.");
    setSaving(true);
    try {
      // Saat mengubah, kolom yang dikosongkan dikirim null supaya benar-benar terhapus.
      const text = (value: string) => value.trim() || (customer ? null : undefined);
      const payload = {
        name: text(form.name),
        phone: text(form.phone),
        email: text(form.email),
        address: text(form.address),
        birthday: text(form.birthday),
        notes: text(form.notes),
        credit_limit: form.credit_limit,
      };
      if (customer) await apiClient.patch(`/customers/${customer.id}`, payload);
      else await apiClient.post("/customers", payload);
      toast.success(customer ? "Pelanggan diperbarui." : "Pelanggan ditambahkan.");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan pelanggan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={customer ? "Ubah Pelanggan" : "Pelanggan Baru"} className="sm:max-w-2xl">
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name">Nama</Label>
            <Input id="name" autoFocus maxLength={150} value={form.name} onChange={set("name")} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="phone">Telepon / WhatsApp</Label>
            <Input
              id="phone"
              type="tel"
              inputMode="tel"
              placeholder="0812…"
              maxLength={30}
              value={form.phone}
              onChange={set("phone")}
              aria-describedby={duplicate ? "phone-duplicate" : undefined}
            />
            {duplicate && (
              <p id="phone-duplicate" role="status" className="text-xs text-warning">
                Nomor ini sudah dipakai{" "}
                <Link href={`/customers/${duplicate.id}`} onClick={onClose} className="font-medium underline">
                  {duplicate.name ?? "pelanggan lain"}
                </Link>
                . Pastikan bukan pelanggan yang sama.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email">Email {optional}</Label>
            <Input id="email" type="email" value={form.email} onChange={set("email")} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="birthday">Tanggal lahir {optional}</Label>
            <Input id="birthday" type="date" max={todayIso()} value={form.birthday} onChange={set("birthday")} />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="address">Alamat {optional}</Label>
          <Input id="address" value={form.address} onChange={set("address")} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="notes">Catatan {optional}</Label>
          <textarea
            id="notes"
            rows={2}
            placeholder="mis. bayar mingguan, alergi pewangi"
            value={form.notes}
            onChange={set("notes")}
            className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="credit_limit">Limit kasbon (Rp)</Label>
          <MoneyInput
            id="credit_limit"
            placeholder="0"
            className="sm:max-w-xs"
            value={form.credit_limit}
            onValueChange={(credit_limit) => setForm((f) => ({ ...f, credit_limit }))}
          />
          <p className="text-xs text-muted-foreground">Kosong atau 0 = pelanggan tidak boleh berutang.</p>
        </div>
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Menyimpan..." : "Simpan"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
