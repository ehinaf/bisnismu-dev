"use client";

import { useState } from "react";
import { FieldError } from "@/components/promotions/value-fields";
import { Input } from "@/components/ui/input";

// Pilih banyak (produk/kategori) dengan pencarian — daftar produk bisa ratusan.
export function CheckList({
  label,
  options,
  selected,
  error,
  onChange,
}: {
  label: string;
  options: Array<{ id: string; name: string }>;
  selected: string[];
  error?: string;
  onChange: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  // Yang sudah terpilih saat dibuka ditaruh paling atas; urutan tidak berubah
  // saat dicentang supaya baris tidak melompat di bawah kursor.
  const [pinned] = useState(() => new Set(selected));
  const q = query.trim().toLowerCase();
  const visible = options
    .filter((o) => !q || o.name.toLowerCase().includes(q))
    .sort((a, b) => Number(pinned.has(b.id)) - Number(pinned.has(a.id)));
  const unpicked = visible.filter((o) => !selected.includes(o.id));

  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  }

  if (options.length === 0) {
    return (
      <div data-invalid={error ? true : undefined}>
        <p className="text-sm text-muted-foreground">Belum ada {label}. Tambahkan dulu di menu Produk.</p>
        <FieldError message={error} />
      </div>
    );
  }

  const linkClass =
    "rounded text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <fieldset className="flex flex-col gap-1.5" data-invalid={error ? true : undefined}>
      <legend className="sr-only">Pilih {label}</legend>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">
          Pilih {label} <span className="font-normal text-muted-foreground">({selected.length} dipilih)</span>
        </span>
        <span className="flex gap-3">
          {unpicked.length > 0 && (
            <button type="button" className={linkClass} onClick={() => onChange([...selected, ...unpicked.map((o) => o.id)])}>
              {q ? `Pilih ${unpicked.length} hasil` : "Pilih semua"}
            </button>
          )}
          {selected.length > 0 && (
            <button type="button" className={linkClass} onClick={() => onChange([])}>
              Kosongkan
            </button>
          )}
        </span>
      </div>
      {options.length > 8 && (
        <Input aria-label={`Cari ${label}`} placeholder={`Cari ${label}...`} value={query} onChange={(e) => setQuery(e.target.value)} />
      )}
      <div className="max-h-48 overflow-y-auto overscroll-contain rounded-lg border border-border">
        {visible.map((o) => (
          <label key={o.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-muted/50">
            <input type="checkbox" className="h-4 w-4 accent-primary" checked={selected.includes(o.id)} onChange={() => toggle(o.id)} />
            <span className="min-w-0 truncate">{o.name}</span>
          </label>
        ))}
        {visible.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">Tidak ada yang cocok.</p>}
      </div>
      <FieldError message={error} />
    </fieldset>
  );
}
