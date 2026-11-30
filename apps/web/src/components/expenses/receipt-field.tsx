"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { apiClient } from "@/lib/api-client";
import { ACCEPTED_IMAGE_TYPES, resizeImage } from "@/lib/image-resize";

/** Sisi terpanjang foto nota — tulisan kecil di struk masih terbaca. */
const RECEIPT_MAX_SIDE = 1600;

function useObjectUrl(blob: Blob | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return setUrl(null);
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

/** Foto nota di form pengeluaran; perubahan baru dikirim bersama tombol Simpan. */
export function ReceiptField({
  savedPath,
  picked,
  removed,
  onPick,
  onRemove,
}: {
  /** Alamat API nota yang sudah tersimpan; null = belum ada. */
  savedPath: string | null;
  picked: Blob | null;
  removed: boolean;
  onPick: (blob: Blob) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState(false);

  useEffect(() => {
    if (!savedPath) return;
    let active = true;
    apiClient
      .download(savedPath)
      .then((blob) => active && setSaved(blob))
      .catch(() => active && setError("Foto nota tersimpan tidak bisa dimuat."));
    return () => {
      active = false;
    };
  }, [savedPath]);

  const showSaved = !!savedPath && !picked && !removed;
  const url = useObjectUrl(picked ?? (showSaved ? saved : null));
  const attached = !!picked || showSaved;

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      onPick(await resizeImage(file, RECEIPT_MAX_SIDE));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses foto.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">Foto nota (opsional)</span>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => (url ? setViewing(true) : inputRef.current?.click())}
          aria-label={url ? "Lihat foto nota" : "Tambah foto nota"}
          className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-border text-muted-foreground transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element -- blob: dari berkas ber-login
            <img src={url} alt="" className="h-full w-full object-cover" />
          ) : busy || (showSaved && !error) ? (
            <Loader2 aria-hidden className="h-5 w-5 animate-spin" />
          ) : (
            <Camera aria-hidden className="h-5 w-5" />
          )}
        </button>
        <div className="flex min-w-0 flex-col items-start gap-1">
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
              {attached ? "Ganti foto" : "Pilih foto"}
            </Button>
            {attached && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={onRemove}
              >
                Hapus foto
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {picked || removed ? "Perubahan foto berlaku setelah disimpan." : "Dari kamera atau galeri."}
          </p>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="receipt-input"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />
      {/* Portal: modal di dalam panel modal lain akan terpotong. */}
      {viewing &&
        url &&
        createPortal(
          <Modal open onClose={() => setViewing(false)} title="Foto nota" className="sm:max-w-2xl">
            {/* eslint-disable-next-line @next/next/no-img-element -- blob: dari berkas ber-login */}
            <img src={url} alt="Foto nota" className="mx-auto max-h-[70dvh] w-auto max-w-full rounded-lg" />
          </Modal>,
          document.body,
        )}
    </div>
  );
}
