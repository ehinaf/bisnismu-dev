"use client";

import { useEffect, useRef, useState } from "react";
import { PasswordInput } from "@/components/auth/password-input";
import { FormError } from "@/components/auth/form-error";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { ApiError, apiClient } from "@/lib/api-client";
import { saveToken } from "@/lib/auth";
import { toast } from "@/lib/stores/toast-store";

const EMPTY = { current: "", next: "", repeat: "" };

/** Ganti password akun sendiri. Perangkat lain diminta masuk lagi; perangkat ini tetap masuk. */
export function ChangePasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const currentRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setForm(EMPTY);
    setError(null);
    // StrictMode merebut autoFocus di dalam Modal — fokuskan setelah efeknya selesai.
    const frame = requestAnimationFrame(() => currentRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.current) return setError("Isi password lama.");
    if (form.next.length < 8) return setError("Password baru minimal 8 karakter.");
    if (form.next !== form.repeat) return setError("Ulangan password baru tidak sama.");
    setBusy(true);
    setError(null);
    try {
      const { accessToken } = await apiClient.put<{ accessToken: string }>("/auth/password", {
        current_password: form.current,
        new_password: form.next,
      });
      saveToken(accessToken);
      toast.success("Password diganti. Perangkat lain akan diminta masuk lagi.");
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal mengganti password.");
    } finally {
      setBusy(false);
    }
  }

  const field = (key: keyof typeof EMPTY, label: string, autoComplete: string) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`password-${key}`}>{label}</Label>
      <PasswordInput
        id={`password-${key}`}
        ref={key === "current" ? currentRef : undefined}
        autoComplete={autoComplete}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </div>
  );

  return (
    <Modal open={open} onClose={onClose} title="Ganti password" description="Minimal 8 karakter.">
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {field("current", "Password lama", "current-password")}
        {field("next", "Password baru", "new-password")}
        {field("repeat", "Ulangi password baru", "new-password")}
        <FormError message={error} />
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Menyimpan..." : "Simpan password"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
