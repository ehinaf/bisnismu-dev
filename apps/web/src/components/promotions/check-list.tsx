"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";

// Pilih banyak (produk/kategori) dengan pencarian — daftar produk bisa ratusan.
export function CheckList({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: Array<{ id: string; name: string }>;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const visible = options.filter((o) => !q || o.name.toLowerCase().includes(q));

  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  }

  if (options.length === 0) {
    return <p className="text-sm text-muted-foreground">Belum ada {label}. Tambahkan dulu di menu Produk.</p>;
  }

  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">
        Pilih {label} <span className="font-normal text-muted-foreground">({selected.length} dipilih)</span>
      </legend>
      {options.length > 8 && (
        <Input aria-label={`Cari ${label}`} placeholder={`Cari ${label}...`} value={query} onChange={(e) => setQuery(e.target.value)} />
      )}
      <div className="max-h-44 overflow-y-auto overscroll-contain rounded-lg border border-border">
        {visible.map((o) => (
          <label key={o.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-muted/50">
            <input type="checkbox" className="h-4 w-4 accent-primary" checked={selected.includes(o.id)} onChange={() => toggle(o.id)} />
            <span className="min-w-0 truncate">{o.name}</span>
          </label>
        ))}
        {visible.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">Tidak ada yang cocok.</p>}
      </div>
    </fieldset>
  );
}
