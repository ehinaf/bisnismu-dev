"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { apiClient, ApiError } from "@/lib/api-client";
import { toast } from "@/lib/stores/toast-store";
import type { Supplier } from "@/lib/types";

export function SupplierFormModal({
  supplier,
  onSaved,
  onClose,
}: {
  /** null = supplier baru. */
  supplier: Supplier | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState({
    name: supplier?.name ?? "",
    contact_person: supplier?.contact_person ?? "",
    phone: supplier?.phone ?? "",
    email: supplier?.email ?? "",
    address: supplier?.address ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    setError(null);
    if (!form.name.trim()) return setError("Nama supplier wajib diisi.");
    // Saat mengubah, teks kosong dikirim supaya kolom bisa dikosongkan.
    // Email kosong tidak lolos validasi server, jadi tidak dikirim.
    const optional = (value: string) => value.trim() || (supplier ? "" : undefined);
    const body = {
      name: form.name.trim(),
      contact_person: optional(form.contact_person),
      phone: optional(form.phone),
      email: form.email.trim() || undefined,
      address: optional(form.address),
    };
    setSaving(true);
    try {
      if (supplier) await apiClient.patch(`/procurement/suppliers/${supplier.id}`, body);
      else await apiClient.post("/procurement/suppliers", body);
      toast.success(supplier ? "Supplier diperbarui." : "Supplier ditambahkan.");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan supplier.");
    } finally {
      setSaving(false);
    }
  }

  const field = (
    key: keyof typeof form,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`supplier-${key}`}>{label}</Label>
      <Input
        id={`supplier-${key}`}
        value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
        {...props}
      />
    </div>
  );

  return (
    <Modal open onClose={onClose} title={supplier ? "Ubah Supplier" : "Supplier Baru"} className="sm:max-w-lg">
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        {field("name", "Nama supplier", { autoFocus: true, maxLength: 150 })}
        <div className="grid gap-4 sm:grid-cols-2">
          {field("contact_person", "Nama kontak (opsional)", { maxLength: 100 })}
          {field("phone", "Telepon (opsional)", { type: "tel", inputMode: "tel", maxLength: 30 })}
        </div>
        {field("email", "Email (opsional)", { type: "email", maxLength: 150 })}
        {field("address", "Alamat (opsional)")}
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
