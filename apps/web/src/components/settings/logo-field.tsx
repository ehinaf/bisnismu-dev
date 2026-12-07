"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiClient, ApiError, assetUrl } from "@/lib/api-client";
import { ACCEPTED_IMAGE_TYPES, resizeImage } from "@/lib/image-resize";
import { useSettingsStore } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";

/** Sisi terpanjang logo setelah dikecilkan — cukup tajam di kop faktur A4. */
const LOGO_MAX_SIDE = 480;

/** Logo usaha untuk kop faktur. Langsung tersimpan saat dipilih (tidak ikut tombol Simpan). */
export function LogoField() {
  const settings = useSettingsStore((s) => s.settings);
  const setSettings = useSettingsStore((s) => s.setSettings);
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const src = assetUrl(settings?.logo_url);

  async function upload(file: File | undefined) {
    if (!file || !settings) return;
    setError(null);
    setBusy(true);
    try {
      const blob = await resizeImage(file, LOGO_MAX_SIDE);
      const form = new FormData();
      form.append("file", blob, blob.type === "image/webp" ? "logo.webp" : "logo.jpg");
      const { logo_url } = await apiClient.upload<{ logo_url: string }>("/tenant/business/logo", form);
      setSettings({ ...settings, logo_url });
      toast.success("Logo disimpan.");
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Gagal mengunggah logo.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove() {
    if (!settings) return;
    setBusy(true);
    try {
      await apiClient.delete("/tenant/business/logo");
      setSettings({ ...settings, logo_url: null });
      toast.success("Logo dihapus.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menghapus logo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium leading-none">Logo usaha</span>
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          aria-label={src ? "Ganti logo" : "Pilih logo"}
          className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-muted/30 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {busy ? (
            <Loader2 aria-hidden className="h-5 w-5 animate-spin text-muted-foreground" />
          ) : src ? (
            // eslint-disable-next-line @next/next/no-img-element -- berkas unggahan API, bukan aset build
            <img src={src} alt="Logo usaha" className="h-full w-full object-contain p-1.5" />
          ) : (
            <ImagePlus aria-hidden className="h-6 w-6 text-muted-foreground" />
          )}
        </button>
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            Tampil di kop faktur. JPG, PNG, atau WebP — latar transparan paling rapi. Langsung tersimpan.
          </p>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
              {src ? "Ganti logo" : "Pilih logo"}
            </Button>
            {src && (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void remove()}>
                <Trash2 className="h-4 w-4" /> Hapus
              </Button>
            )}
          </div>
        </div>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        className="hidden"
        onChange={(e) => void upload(e.target.files?.[0])}
      />
    </div>
  );
}
