"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { apiClient, ApiError } from "@/lib/api-client";
import { findCategoryByName } from "@/lib/expenses";
import { toast } from "@/lib/stores/toast-store";
import type { ExpenseCategory } from "@/lib/types";

// Tambah & ubah nama saja: tabel kategori tidak punya deleted_at.
export function CategoryManagerModal({
  categories,
  onSaved,
  onClose,
}: {
  categories: ExpenseCategory[];
  onSaved: (category: ExpenseCategory) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [added, setAdded] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(name: string, id?: string) {
    const trimmed = name.trim();
    if (!trimmed) return setError("Nama kategori wajib diisi.");
    const twin = findCategoryByName(categories, trimmed);
    if (twin && twin.id !== id) return setError(`Kategori "${twin.name}" sudah ada.`);
    setError(null);
    setSaving(true);
    try {
      const saved = id
        ? await apiClient.patch<ExpenseCategory>(`/expenses/categories/${id}`, { name: trimmed })
        : await apiClient.post<ExpenseCategory>("/expenses/categories", { name: trimmed });
      onSaved(saved);
      toast.success(id ? "Nama kategori diubah." : `Kategori ${saved.name} ditambahkan.`);
      if (id) setEditing(null);
      else setAdded("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan kategori.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Kelola Kategori" description="Berlaku untuk semua outlet">
      <div className="flex flex-col gap-4">
        {categories.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada kategori. Tambahkan yang pertama di bawah.</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {categories.map((c) => (
              <li key={c.id} className="px-3 py-2">
                {editing?.id === c.id ? (
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!saving) void save(editing.name, c.id);
                    }}
                  >
                    <Input
                      autoFocus
                      aria-label={`Nama baru untuk ${c.name}`}
                      maxLength={100}
                      value={editing.name}
                      onChange={(e) => setEditing({ id: c.id, name: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key !== "Escape") return;
                        // Escape hanya membatalkan ubah nama, modal tetap terbuka.
                        e.stopPropagation();
                        setEditing(null);
                        setError(null);
                      }}
                    />
                    <Button type="submit" disabled={saving}>
                      Simpan
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setEditing(null);
                        setError(null);
                      }}
                    >
                      Batal
                    </Button>
                  </form>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-sm font-medium">{c.name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Ubah nama ${c.name}`}
                      onClick={() => {
                        setEditing({ id: c.id, name: c.name });
                        setError(null);
                      }}
                    >
                      Ubah nama
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!saving) void save(added);
          }}
        >
          <Input
            aria-label="Nama kategori baru"
            placeholder="Nama kategori baru"
            maxLength={100}
            value={added}
            onChange={(e) => setAdded(e.target.value)}
          />
          <Button type="submit" disabled={saving || !added.trim()}>
            Tambah
          </Button>
        </form>
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
