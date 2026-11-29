"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format";
import { toast } from "@/lib/stores/toast-store";
import type { CatalogItem, Customer, PosItemOptions, StaffOption } from "@/lib/types";

export function BookingFormModal({
  outletId,
  outletName,
  services,
  customers,
  staff,
  onSaved,
  onClose,
}: {
  outletId: string;
  outletName: string;
  services: CatalogItem[];
  customers: Customer[];
  staff: StaffOption[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const [serviceId, setServiceId] = useState("");
  const [variants, setVariants] = useState<PosItemOptions["variants"]>([]);
  const [variantId, setVariantId] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [staffId, setStaffId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Layanan bervarian harus dipilih variannya supaya harga & pembayaran cocok.
  useEffect(() => {
    setVariants([]);
    setVariantId("");
    if (!serviceId) return;
    let active = true;
    apiClient
      .get<PosItemOptions>(`/catalog/items/${serviceId}/pos-options`)
      .then((options) => active && setVariants(options.variants))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [serviceId]);

  async function handleSubmit() {
    setError(null);
    if (!serviceId) return setError("Pilih layanan.");
    if (variants.length > 0 && !variantId) return setError("Pilih varian layanan.");
    if (!scheduledAt) return setError("Isi jadwal.");
    setSaving(true);
    try {
      await apiClient.post("/bookings", {
        outlet_id: outletId,
        customer_id: customerId || undefined,
        assigned_to: staffId || undefined,
        scheduled_at: new Date(scheduledAt).toISOString(),
        items: [{ item_id: serviceId, variant_id: variantId || undefined, quantity: 1 }],
      });
      toast.success("Booking dibuat.");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal membuat booking.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Booking Baru" description={outletName} className="sm:max-w-lg">
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="booking-service">Layanan</Label>
          <Select id="booking-service" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            <option value="">Pilih layanan</option>
            {services.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · {formatCurrency(item.base_price)}
              </option>
            ))}
          </Select>
          {services.length === 0 && (
            <p className="text-xs text-warning">Belum ada produk berjenis Jasa. Tambahkan di menu Produk.</p>
          )}
        </div>
        {variants.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="booking-variant">Varian</Label>
            <Select id="booking-variant" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
              <option value="">Pilih varian</option>
              {variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </Select>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="booking-time">Jadwal</Label>
          <Input
            id="booking-time"
            type="datetime-local"
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="booking-customer">Pelanggan (opsional)</Label>
            <Select id="booking-customer" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">Tanpa pelanggan</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name ?? c.phone ?? "Pelanggan"}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="booking-staff">Staf (opsional)</Label>
            <Select id="booking-staff" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
              <option value="">Belum ditugaskan</option>
              {staff.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </Select>
          </div>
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
            {saving ? "Menyimpan..." : "Simpan booking"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
