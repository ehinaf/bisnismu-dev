"use client";

import { useCallback, useRef, useState } from "react";
import { apiClient, ApiError } from "@/lib/api-client";
import { decimal } from "@/lib/money";
import { parseQuantity, quantityToInput } from "@/lib/stock";
import type { OpnameLine } from "@/lib/stock-ops";
import type { StockOpname } from "@/lib/types";

/**
 * Simpan otomatis hitungan opname, satu baris per kiriman. Server membandingkan
 * hitungan dengan stok sistem SAAT disimpan, jadi hanya baris yang benar-benar
 * diketik yang dikirim — sekadar melewati kolomnya tidak mengubah apa pun.
 */
export function useOpnameCounts(opnameId: string, lines: OpnameLine[], onLineSaved: (line: OpnameLine) => void) {
  // Isian yang belum dipastikan tersimpan. Ref = nilai terbaru untuk antrean.
  const draftsRef = useRef<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  // Antrean tunggal: urutan simpan di server sama dengan urutan mengetik.
  const queue = useRef(Promise.resolve());
  const linesRef = useRef(lines);
  linesRef.current = lines;

  const setDraft = useCallback((id: string, value: string | null) => {
    const next = { ...draftsRef.current };
    if (value === null) delete next[id];
    else next[id] = value;
    draftsRef.current = next;
    setDrafts(next);
  }, []);

  const setError = useCallback((id: string, message: string | null) => {
    setErrors((current) => {
      if (!message && !(id in current)) return current;
      const next = { ...current };
      if (message) next[id] = message;
      else delete next[id];
      return next;
    });
  }, []);

  const type = useCallback(
    (id: string, value: string) => {
      setDraft(id, value);
      setError(id, null);
    },
    [setDraft, setError],
  );

  const commit = useCallback(
    (id: string) => {
      if (draftsRef.current[id] === undefined) return;
      queue.current = queue.current.then(async () => {
        // Dibaca saat giliran tiba: isian yang sudah tersimpan tidak dikirim dua kali.
        const value = draftsRef.current[id];
        if (value === undefined) return;
        // Dikosongkan = batal, kembali ke angka tersimpan.
        if (value.trim() === "") return setDraft(id, null);
        const line = linesRef.current.find((l) => l.id === id);
        const counted = parseQuantity(value);
        if (Number.isNaN(counted)) return setError(id, "Angka tidak terbaca. Contoh: 1.000 atau 2,5.");
        if (line && !line.item.unit?.allow_decimal && !Number.isInteger(counted)) {
          return setError(id, `Satuan ${line.item.unit?.symbol ?? "ini"} tidak boleh pecahan.`);
        }
        setError(id, null);
        setSaving((current) => new Set(current).add(id));
        try {
          const opname = await apiClient.put<StockOpname>(`/inventory/opnames/${opnameId}/counts`, {
            items: [{ id, counted_qty: counted }],
          });
          const saved = opname.items.find((l) => l.id === id);
          if (saved) {
            // Langsung, tanpa menunggu render: scan berikutnya membaca angka ini.
            linesRef.current = linesRef.current.map((l) => (l.id === id ? saved : l));
            onLineSaved(saved);
          }
          // Diketik ulang selagi menyimpan → biarkan, giliran berikutnya yang kirim.
          if (draftsRef.current[id] === value) setDraft(id, null);
        } catch (err) {
          const reason = err instanceof ApiError ? err.message : "Koneksi bermasalah.";
          setError(id, `Belum tersimpan: ${reason}`);
        } finally {
          setSaving((current) => {
            const next = new Set(current);
            next.delete(id);
            return next;
          });
        }
      });
    },
    [opnameId, onLineSaved, setDraft, setError],
  );

  /** Scan barcode: tambah 1 ke hitungan baris ini lalu simpan. Mengembalikan angka barunya. */
  const addOne = useCallback(
    (id: string) => {
      const line = linesRef.current.find((l) => l.id === id);
      const draft = draftsRef.current[id];
      const base = draft !== undefined ? parseQuantity(draft) : line?.counted_at ? Number(line.counted_qty) : 0;
      const next = decimal(Number.isNaN(base) ? 0 : base)
        .plus(1)
        .toNumber();
      type(id, quantityToInput(next));
      commit(id);
      return next;
    },
    [type, commit],
  );

  /** Simpan semua isian yang tersisa. Hasil = id baris yang tetap belum tersimpan. */
  const flush = useCallback(async () => {
    Object.keys(draftsRef.current).forEach(commit);
    await queue.current;
    return Object.keys(draftsRef.current);
  }, [commit]);

  return { drafts, errors, saving, type, commit, addOne, flush };
}
