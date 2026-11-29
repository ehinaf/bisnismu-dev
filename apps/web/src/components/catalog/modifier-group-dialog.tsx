"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { toast } from "@/lib/stores/toast-store";
import type { ModifierGroupDetail } from "@/lib/types";

const digits = (text: string) => text.replace(/\D/g, "").slice(0, 2);

// Dipasang hanya saat terbuka, jadi isi awal form cukup dibaca sekali.
export function ModifierGroupDialog({
  group,
  onClose,
  onSaved,
}: {
  group: ModifierGroupDetail | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(group?.name ?? "");
  const [multiple, setMultiple] = useState(group?.selection_type === "multiple");
  const [required, setRequired] = useState(group?.is_required ?? false);
  const [min, setMin] = useState(String(group?.min_select || 1));
  const [max, setMax] = useState(String(group && group.max_select > 1 ? group.max_select : 3));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    setError(null);
    if (!name.trim()) return setError("Nama grup wajib diisi.");
    if (multiple && Number(max) < 1) return setError("Maksimal pilihan minimal 1.");
    if (multiple && required && (Number(min) < 1 || Number(min) > Number(max))) {
      return setError("Minimal pilihan harus antara 1 dan maksimal pilihan.");
    }
    const body = {
      name: name.trim(),
      selection_type: multiple ? "multiple" : "single",
      is_required: required,
      min_select: required ? (multiple ? Number(min) : 1) : 0,
      max_select: multiple ? Number(max) : 1,
    };
    setSaving(true);
    try {
      if (group) await apiClient.patch(`/catalog/modifier-groups/${group.id}`, body);
      else await apiClient.post("/catalog/modifier-groups", body);
      toast.success(group ? "Grup diperbarui." : `Grup ${body.name} dibuat — tambahkan pilihannya.`);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan grup.");
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={group ? "Ubah Grup" : "Grup Modifier Baru"}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="group-name">Nama grup</Label>
          <Input id="group-name" autoFocus maxLength={100} placeholder="mis. Level Pedas, Topping" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="group-type">Cara memilih</Label>
          <Select id="group-type" value={multiple ? "multiple" : "single"} onChange={(e) => setMultiple(e.target.value === "multiple")}>
            <option value="single">Pilih satu</option>
            <option value="multiple">Boleh lebih dari satu</option>
          </Select>
        </div>
        <label className="flex items-center gap-2.5 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-primary" checked={required} onChange={(e) => setRequired(e.target.checked)} />
          Wajib dipilih kasir sebelum produk masuk keranjang
        </label>
        {multiple && (
          <div className="grid grid-cols-2 gap-3">
            {required && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="group-min">Minimal pilihan</Label>
                <Input id="group-min" inputMode="numeric" value={min} onChange={(e) => setMin(digits(e.target.value))} />
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="group-max">Maksimal pilihan</Label>
              <Input id="group-max" inputMode="numeric" value={max} onChange={(e) => setMax(digits(e.target.value))} />
            </div>
          </div>
        )}
        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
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
