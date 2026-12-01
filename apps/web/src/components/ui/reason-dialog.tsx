"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { ApiError } from "@/lib/api-client";

/** Dialog berisi alasan wajib (3–255 huruf) untuk aksi yang tercatat di audit. */
export function ReasonDialog({
  title,
  description,
  label,
  placeholder,
  confirmLabel,
  destructive,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  label: string;
  placeholder: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => ref.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <Modal open onClose={() => !busy && onClose()} title={title} className="sm:max-w-md">
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (reason.trim().length < 3) return setError("Tulis alasannya (minimal 3 huruf).");
          setBusy(true);
          setError(null);
          try {
            await onConfirm(reason.trim());
            onClose();
          } catch (err) {
            setError(err instanceof ApiError ? err.message : "Gagal menyimpan.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-muted-foreground">{description}</p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reason-input">{label}</Label>
          <Input
            id="reason-input"
            ref={ref}
            maxLength={255}
            placeholder={placeholder}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={busy}>
            {busy ? "Menyimpan..." : confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
