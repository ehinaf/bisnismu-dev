"use client";

import { useRef, useState, type CSSProperties } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { categoryHue, productInitials } from "@/lib/category-colors";
import { ACCEPTED_IMAGE_TYPES, resizeImage } from "@/lib/image-resize";
import { cn } from "@/lib/utils";

/**
 * Kotak foto produk: klik / seret foto ke kotak, langsung dikecilkan di
 * browser. Foto baru disimpan bersama tombol "Simpan" form (bukan saat dipilih).
 */
export function ItemPhotoField({
  src,
  name,
  categoryId,
  onPick,
  onRemove,
}: {
  /** URL tampilan (foto tersimpan atau pratinjau blob:). */
  src: string | null;
  name: string;
  categoryId: string | null;
  onPick: (blob: Blob) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const hue = categoryHue(categoryId);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      onPick(await resizeImage(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses foto.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="flex items-start gap-4">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFile(e.dataTransfer.files[0]);
        }}
        aria-label={src ? "Ganti foto produk" : "Tambah foto produk"}
        style={hue ? ({ "--cat": hue } as CSSProperties) : undefined}
        className={cn(
          "group relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          src ? "border-transparent" : "border-border hover:border-primary/60",
          dragging && "border-primary bg-primary/5",
          !src && (hue ? "bg-[hsl(var(--cat)_55%/0.12)] text-[hsl(var(--cat)_30%)] dark:text-[hsl(var(--cat)_78%)]" : "bg-muted text-muted-foreground"),
        )}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- pratinjau blob: / foto unggahan
          <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : name.trim() ? (
          <span aria-hidden className="text-2xl font-semibold tracking-wide opacity-60 transition-opacity group-hover:opacity-20">
            {productInitials(name)}
          </span>
        ) : (
          <ImagePlus aria-hidden className="h-6 w-6 opacity-60 transition-opacity group-hover:opacity-0" />
        )}
        <span
          aria-hidden
          className={cn(
            "absolute inset-0 flex flex-col items-center justify-center gap-1 text-xs font-medium transition-opacity",
            src ? "bg-slate-950/50 text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" : "opacity-0 group-hover:opacity-100",
            busy && "opacity-100",
          )}
        >
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
          {busy ? "Memproses" : src ? "Ganti" : "Tambah"}
        </span>
      </button>

      <div className="flex min-w-0 flex-col gap-2 pt-1">
        <div>
          <p className="text-sm font-medium">Foto produk <span className="font-normal text-muted-foreground">(opsional)</span></p>
          <p className="text-xs text-muted-foreground">
            Membantu kasir menemukan produk lebih cepat. Tanpa foto, kartu memakai inisial & warna kategori.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
            {src ? "Ganti foto" : "Pilih foto"}
          </Button>
          {src && (
            <Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={onRemove}>
              Hapus
            </Button>
          )}
        </div>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />
    </div>
  );
}
