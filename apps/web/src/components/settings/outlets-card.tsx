"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { AvatarBlock } from "@/components/ui/avatar-block";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { useOutletStore } from "@/lib/stores/outlet-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import type { Outlet } from "@/lib/types";

interface FormState {
  id: string | null;
  name: string;
  address: string;
  phone: string;
}

const EMPTY_FORM: FormState = { id: null, name: "", address: "", phone: "" };

// Daftar outlet dibaca dari store yang sama dengan pemilih outlet di topbar,
// jadi setelah simpan cukup muat ulang store — pemilih ikut berubah.
export function OutletsCard() {
  const router = useRouter();
  const outlets = useOutletStore((s) => s.outlets);
  const loaded = useOutletStore((s) => s.loaded);
  const activeOutletId = useOutletStore((s) => s.activeOutletId);
  const setOutlets = useOutletStore((s) => s.setOutlets);
  const setActiveOutlet = useOutletStore((s) => s.setActiveOutlet);
  const tablesEnabled = !!useBusinessSettings()?.enable_tables;
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState<Outlet | null>(null);

  const activeCount = outlets.filter((o) => o.is_active).length;
  // Aktif dulu, lalu urutan dibuat (urutan dari API).
  const sorted = [...outlets].sort((a, b) => Number(b.is_active) - Number(a.is_active));

  function openEdit(o: Outlet) {
    setFormError(null);
    setForm({ id: o.id, name: o.name, address: o.address ?? "", phone: o.phone ?? "" });
  }

  async function reload() {
    const next = await apiClient.get<Outlet[]>("/tenant/outlets");
    setOutlets(next);
    // Outlet yang sedang dipakai baru saja dinonaktifkan → pindah ke outlet aktif lain.
    const current = next.find((o) => o.id === useOutletStore.getState().activeOutletId);
    const fallback = next.find((o) => o.is_active);
    if (current && !current.is_active && fallback) setActiveOutlet(fallback.id);
  }

  async function handleSubmit() {
    if (!form) return;
    setFormError(null);
    if (!form.name.trim()) return setFormError("Nama outlet wajib diisi.");

    const body = { name: form.name.trim(), address: form.address.trim(), phone: form.phone.trim() };
    setSaving(true);
    try {
      if (form.id) await apiClient.patch(`/tenant/outlets/${form.id}`, body);
      else await apiClient.post("/tenant/outlets", body);
      await reload();
      toast.success(form.id ? `${body.name} diperbarui.` : `${body.name} ditambahkan. Isi stok awalnya di menu Stok.`);
      setForm(null);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Gagal menyimpan outlet.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmToggle() {
    if (!toggling) return;
    setSaving(true);
    try {
      await apiClient.patch(`/tenant/outlets/${toggling.id}`, { is_active: !toggling.is_active });
      await reload();
      toast.success(toggling.is_active ? `${toggling.name} dinonaktifkan.` : `${toggling.name} aktif lagi.`);
      setToggling(null);
    } catch (err) {
      // Dialog ditutup supaya alasan penolakan (mis. shift masih buka) terbaca jelas.
      setToggling(null);
      toast.error(err instanceof ApiError ? err.message : "Gagal mengubah status outlet.");
    } finally {
      setSaving(false);
    }
  }

  function menuFor(o: Outlet): RowMenuItem[] {
    const lastActive = o.is_active && activeCount <= 1;
    return [
      { label: "Ubah", onSelect: () => openEdit(o) },
      ...(tablesEnabled && o.is_active
        ? [
            {
              label: "Atur meja",
              onSelect: () => {
                setActiveOutlet(o.id);
                router.push("/tables");
              },
            },
          ]
        : []),
      ...(lastActive
        ? []
        : [
            {
              label: o.is_active ? "Nonaktifkan" : "Aktifkan lagi",
              onSelect: () => setToggling(o),
              destructive: o.is_active,
            },
          ]),
    ];
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>Outlet</CardTitle>
          <CardDescription className="mt-1.5">
            Tempat berjualan. Stok, laci kas, dan meja dicatat per outlet; nama, alamat, dan telepon outlet tampil di
            struk.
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
      {!loaded ? (
        <SkeletonRegion label="Memuat outlet">
          <SkeletonRows rows={2} leading className="border-t border-border" />
        </SkeletonRegion>
      ) : outlets.length === 0 ? (
        <p className="border-t border-border px-4 py-4 text-sm text-muted-foreground">
          Belum ada outlet. Tambahkan satu untuk mulai berjualan.
        </p>
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {sorted.map((o) => {
            const contact = [o.address, o.phone].filter(Boolean).join(" · ");
            return (
              <li
                key={o.id}
                className={
                  o.is_active ? "flex items-center gap-3 px-4 py-3" : "flex items-center gap-3 px-4 py-3 opacity-70"
                }
              >
                <AvatarBlock name={o.name} seed={o.is_active ? o.id : null} />
                <button
                  type="button"
                  onClick={() => openEdit(o)}
                  className="min-w-0 flex-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {o.name}
                    {o.id === activeOutletId && o.is_active && <Badge variant="info">Sedang dipakai</Badge>}
                    {!o.is_active && <Badge variant="muted">Nonaktif</Badge>}
                  </span>
                  <span
                    className={contact ? "block truncate text-xs text-muted-foreground" : "block text-xs text-warning"}
                  >
                    {contact || "Alamat & telepon belum diisi — struk tampil tanpa kontak"}
                  </span>
                </button>
                <RowMenu label={`Aksi ${o.name}`} items={menuFor(o)} />
              </li>
            );
          })}
        </ul>
      )}
      {loaded && activeCount === 1 && outlets.length > 0 && (
        <p className="border-t border-border bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
          Outlet aktif terakhir tidak bisa dinonaktifkan — usaha butuh minimal satu outlet untuk berjualan.
        </p>
      )}

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.id ? "Ubah outlet" : "Tambah outlet"}>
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
              <Label htmlFor="outlet-name">Nama outlet</Label>
              <Input
                id="outlet-name"
                autoFocus
                maxLength={150}
                placeholder="mis. Cabang Ciracas"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="outlet-address">Alamat</Label>
              <Input
                id="outlet-address"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="outlet-phone">Telepon / WhatsApp</Label>
              <Input
                id="outlet-phone"
                type="tel"
                maxLength={30}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">Alamat & telepon tampil di bagian atas struk outlet ini.</p>
            </div>
            {formError && (
              <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {formError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setForm(null)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={toggling !== null}
        title={toggling?.is_active ? `Nonaktifkan ${toggling.name}?` : `Aktifkan ${toggling?.name ?? ""} lagi?`}
        description={
          toggling?.is_active
            ? "Outlet ini hilang dari pemilih outlet dan tidak bisa dipakai berjualan. Riwayat penjualan, stok, dan laporannya tetap tersimpan. Shift laci harus ditutup dan order yang ditahan harus selesai dulu."
            : "Outlet ini muncul lagi di pemilih outlet dan bisa dipakai berjualan."
        }
        confirmLabel={toggling?.is_active ? "Nonaktifkan" : "Aktifkan"}
        destructive={toggling?.is_active}
        busy={saving}
        onConfirm={() => void confirmToggle()}
        onClose={() => setToggling(null)}
      />
    </Card>
  );
}
