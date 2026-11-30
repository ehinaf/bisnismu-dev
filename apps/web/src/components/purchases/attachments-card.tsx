"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { apiClient, ApiError } from "@/lib/api-client";
import { ACCEPTED_IMAGE_TYPES, resizeImage } from "@/lib/image-resize";
import { dateTime } from "@/lib/purchases";
import { toast } from "@/lib/stores/toast-store";
import type { PurchaseOrderDetail } from "@/lib/types";

/** Sisi terpanjang foto nota — tulisan kecil di faktur masih terbaca. */
const MAX_SIDE = 1600;
const MAX_FILES = 10;

type Attachment = PurchaseOrderDetail["attachments"][number];

const pathOf = (orderId: string, id: string) => `/procurement/purchase-orders/${orderId}/attachments/${id}`;

/** Unggah satu foto nota ke PO (dipakai kartu ini dan modal penerimaan). */
export async function uploadPurchaseAttachment(orderId: string, blob: Blob) {
  const form = new FormData();
  form.append("file", blob, "nota");
  return apiClient.upload<Attachment>(`/procurement/purchase-orders/${orderId}/attachments`, form);
}

function Thumb({ orderId, attachment, onOpen }: { orderId: string; attachment: Attachment; onOpen: (url: string) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let objectUrl: string | null = null;
    let active = true;
    apiClient
      .download(pathOf(orderId, attachment.id))
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [orderId, attachment.id]);

  return (
    <button
      type="button"
      disabled={!url}
      onClick={() => url && onOpen(url)}
      aria-label={`Lihat foto nota ${dateTime(attachment.created_at)}`}
      className="flex h-24 w-full items-center justify-center overflow-hidden rounded-lg border border-border bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- blob URL dari API privat
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : failed ? (
        <span className="px-2 text-center text-xs text-muted-foreground">Gagal memuat</span>
      ) : (
        <Loader2 aria-hidden className="h-4 w-4 animate-spin text-muted-foreground" />
      )}
    </button>
  );
}

export function AttachmentsCard({
  order,
  onChanged,
  className,
}: {
  order: Pick<PurchaseOrderDetail, "id" | "attachments">;
  onChanged: () => void;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<{ url: string; attachment: Attachment } | null>(null);
  const [removing, setRemoving] = useState<Attachment | null>(null);
  const full = order.attachments.length >= MAX_FILES;

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      const room = MAX_FILES - order.attachments.length;
      const picked = [...files].slice(0, room);
      for (const file of picked) await uploadPurchaseAttachment(order.id, await resizeImage(file, MAX_SIDE));
      toast.success(picked.length > 1 ? `${picked.length} foto nota ditambahkan.` : "Foto nota ditambahkan.");
      if (files.length > room) toast.info(`Maksimal ${MAX_FILES} foto per PO — sebagian tidak diunggah.`);
      onChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : err instanceof Error ? err.message : "Gagal mengunggah foto.");
      onChanged();
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await apiClient.delete(pathOf(order.id, removing.id));
      toast.success("Foto nota dihapus.");
      setViewing(null);
      onChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menghapus foto.");
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  }

  return (
    <section aria-labelledby="po-files-title" className={className}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="po-files-title" className="text-base font-semibold">
          Foto nota & faktur{" "}
          {order.attachments.length > 0 && (
            <span className="font-normal text-muted-foreground">({order.attachments.length})</span>
          )}
        </h2>
        <Button size="sm" variant="outline" disabled={busy || full} onClick={() => inputRef.current?.click()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />} Tambah
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES}
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => void handleFiles(e.target.files)}
        />
      </div>
      {order.attachments.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Simpan foto nota atau faktur dari supplier sebagai bukti harga dan tagihan. Hanya manajemen yang bisa melihatnya.
        </p>
      ) : (
        <ul className="mt-3 grid grid-cols-3 gap-2">
          {order.attachments.map((a) => (
            <li key={a.id}>
              <Thumb orderId={order.id} attachment={a} onOpen={(url) => setViewing({ url, attachment: a })} />
            </li>
          ))}
        </ul>
      )}
      {full && <p className="mt-2 text-xs text-muted-foreground">Maksimal {MAX_FILES} foto per PO.</p>}

      {viewing && (
        <Modal
          open
          onClose={() => setViewing(null)}
          title="Foto nota"
          description={`${dateTime(viewing.attachment.created_at)}${viewing.attachment.creator ? ` · ${viewing.attachment.creator.name}` : ""}`}
          className="sm:max-w-3xl"
        >
          <div className="flex flex-col gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- blob URL dari API privat */}
            <img src={viewing.url} alt="Foto nota supplier" className="max-h-[70vh] w-full rounded-lg object-contain" />
            <div className="flex justify-between gap-2">
              <Button
                variant="ghost"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setRemoving(viewing.attachment)}
              >
                <Trash2 className="h-4 w-4" /> Hapus
              </Button>
              <a href={viewing.url} download="nota-supplier" className="text-sm font-medium text-primary hover:underline">
                Unduh
              </a>
            </div>
          </div>
        </Modal>
      )}
      <ConfirmDialog
        open={!!removing}
        title="Hapus foto nota?"
        description="Foto tidak tampil lagi di PO ini. Penghapusannya tercatat di log audit."
        confirmLabel="Hapus"
        destructive
        busy={busy}
        onConfirm={() => void remove()}
        onClose={() => setRemoving(null)}
      />
    </section>
  );
}
