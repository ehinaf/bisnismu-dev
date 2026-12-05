"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PackageSearch, ScanLine, Trash2 } from "lucide-react";
import {
  isWasteReason,
  ModeSwitch,
  OTHER_REASON,
  ReasonPicker,
  reasonText,
  STOCK_MODES,
  type StockMode,
} from "@/components/stock/adjust-fields";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient, ApiError } from "@/lib/api-client";
import { decimal } from "@/lib/money";
import { formatQuantity, parseQuantity, quantityToInput } from "@/lib/stock";
import { toast } from "@/lib/stores/toast-store";
import { cn, newClientRef } from "@/lib/utils";
import type { InventoryRow } from "@/lib/types";

/** Sama dengan batas server (adjust-batch). */
const MAX_LINES = 200;
/** Hitung ulang yang mengubah lebih dari separuh stok (atau menjadi 0) dikonfirmasi dulu. */
const BIG_CHANGE_RATIO = 0.5;
const SUGGESTIONS = 8;

interface Line {
  /** id baris inventory */
  id: string;
  amount: string;
}

interface Draft {
  mode: StockMode;
  reason: string | null;
  note: string;
  lines: Line[];
  /** Idempotency key kiriman terakhir yang hasilnya belum pasti. */
  attempt: { payload: string; ref: string } | null;
}

const rowName = (r: InventoryRow) => (r.variant_name ? `${r.item_name} · ${r.variant_name}` : r.item_name);
const withUnit = (value: number, unit: string | null) => `${formatQuantity(value)}${unit ? ` ${unit}` : ""}`;
const storageKey = (outletId: string) => `bisnismu:stock-bulk:${outletId}`;

// Isian disimpan di sessionStorage supaya pindah halaman atau muat ulang tidak
// membuang puluhan angka yang sudah diketik.
function loadDraft(outletId: string, rows: InventoryRow[], preselected: string[]): Draft {
  let saved: Partial<Draft> = {};
  try {
    saved = JSON.parse(window.sessionStorage.getItem(storageKey(outletId)) ?? "{}") as Partial<Draft>;
  } catch {
    // Penyimpanan tidak tersedia atau isinya rusak: mulai dari kosong.
  }
  const known = new Set(rows.map((r) => r.id));
  let lines = (saved.lines ?? []).filter((l) => known.has(l.id));
  if (preselected.length > 0) {
    // Datang dari pilihan di halaman Stok: baris lama tanpa angka tidak ikut dibawa.
    lines = lines.filter((l) => l.amount.trim() !== "" || preselected.includes(l.id));
    const listed = new Set(lines.map((l) => l.id));
    lines = [
      ...lines,
      ...preselected.filter((id) => known.has(id) && !listed.has(id)).map((id) => ({ id, amount: "" })),
    ];
  }
  return {
    mode: saved.mode ?? "in",
    reason: saved.reason ?? null,
    note: saved.note ?? "",
    lines,
    attempt: saved.attempt ?? null,
  };
}

function storeDraft(outletId: string, draft: Draft | null) {
  try {
    if (!draft || (draft.lines.length === 0 && !draft.reason && !draft.note)) {
      window.sessionStorage.removeItem(storageKey(outletId));
    } else {
      window.sessionStorage.setItem(storageKey(outletId), JSON.stringify(draft));
    }
  } catch {
    // Tanpa penyimpanan, halaman tetap berfungsi.
  }
}

/** Hasil satu baris. `error` hanya diisi untuk masalah yang boleh langsung ditampilkan. */
function evaluate(row: InventoryRow, mode: StockMode, amount: string, attempted: boolean) {
  const current = Number(row.quantity_on_hand);
  const text = amount.trim();
  const invalid = (error: string | null) => ({ current, parsed: null, next: null, error });

  if (!text) return invalid(attempted ? "Isi jumlahnya." : null);
  const parsed = parseQuantity(text);
  if (Number.isNaN(parsed)) {
    // "2," atau "1." masih diketik — jangan dulu dimarahi.
    return invalid(!attempted && /[.,]$/.test(text) ? null : "Angka tidak terbaca. Contoh: 1.000 atau 2,5.");
  }
  if (!row.allow_decimal && !Number.isInteger(parsed))
    return invalid(`Satuan ${row.unit_symbol ?? "ini"} tidak boleh pecahan.`);
  if (mode === "out" && parsed > current) return invalid(`Stok hanya ${withUnit(current, row.unit_symbol)}.`);
  if (mode !== "count" && parsed === 0) return invalid(attempted ? "Jumlah harus lebih dari 0." : null);

  const next =
    mode === "in"
      ? decimal(current).plus(parsed).toNumber()
      : mode === "out"
        ? decimal(current).minus(parsed).toNumber()
        : parsed;
  if (next < 0) return invalid("Stok tidak boleh minus.");
  return { current, parsed, next, error: null };
}

/** Banyak barang, satu jenis & alasan, disimpan sekaligus (semua atau tidak sama sekali). */
export function BulkAdjustForm({
  rows,
  outletId,
  preselected,
  onReload,
}: {
  rows: InventoryRow[];
  outletId: string;
  /** id baris inventory yang dipilih di halaman Stok. */
  preselected: string[];
  onReload: () => void;
}) {
  const router = useRouter();
  const [initial] = useState(() => loadDraft(outletId, rows, preselected));
  const [mode, setMode] = useState<StockMode>(initial.mode);
  const [reason, setReason] = useState<string | null>(initial.reason);
  const [note, setNote] = useState(initial.note);
  const [lines, setLines] = useState<Line[]>(initial.lines);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmBig, setConfirmBig] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const attemptRef = useRef(initial.attempt);
  const searchRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const reasonsRef = useRef<HTMLDivElement>(null);
  const amountRefs = useRef(new Map<string, HTMLInputElement>());
  /** Baris yang kolom jumlahnya difokuskan sesudah render berikutnya. */
  const focusLine = useRef<string | null>(null);

  useEffect(() => {
    storeDraft(outletId, { mode, reason, note, lines, attempt: attemptRef.current });
  }, [outletId, mode, reason, note, lines]);

  useEffect(() => {
    const id = focusLine.current;
    if (!id) return;
    focusLine.current = null;
    amountRefs.current.get(id)?.focus();
  }, [lines]);

  const rowById = new Map(rows.map((r) => [r.id, r]));
  const listed = new Set(lines.map((l) => l.id));
  const entries = lines.flatMap((line) => {
    const row = rowById.get(line.id);
    return row ? [{ line, row, result: evaluate(row, mode, line.amount, attempted) }] : [];
  });
  const filled = entries.filter((e) => e.result.next !== null).length;

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const suggestions = words.length
    ? rows
        .filter((r) => {
          const haystack = [r.item_name, r.variant_name, r.sku, r.barcode].join(" ").toLowerCase();
          return words.every((w) => haystack.includes(w));
        })
        .slice(0, SUGGESTIONS)
    : [];

  function touch() {
    setServerError(null);
  }

  function addByPick(row: InventoryRow) {
    touch();
    setQuery("");
    if (listed.has(row.id)) return amountRefs.current.get(row.id)?.focus();
    focusLine.current = row.id;
    setLines((current) => [...current, { id: row.id, amount: "" }]);
  }

  /** Scan barcode/SKU: tiap scan menambah 1 dan fokus tetap di kolom scan. */
  function addByScan(row: InventoryRow) {
    touch();
    setQuery("");
    setLines((current) => {
      const existing = current.find((l) => l.id === row.id);
      if (!existing) return [{ id: row.id, amount: "1" }, ...current];
      const value = parseQuantity(existing.amount);
      const amount = quantityToInput(Number.isNaN(value) ? 1 : decimal(value).plus(1).toNumber());
      return current.map((l) => (l.id === row.id ? { ...l, amount } : l));
    });
  }

  function submitQuery() {
    const code = query.trim().toLowerCase();
    if (!code) return;
    // SKU item dipakai bersama semua variannya: hanya kecocokan tunggal yang dianggap scan.
    for (const field of ["barcode", "sku"] as const) {
      const exact = rows.filter((r) => r[field]?.toLowerCase() === code);
      if (exact.length === 1) return addByScan(exact[0]);
    }
    const pick = suggestions[highlight] ?? suggestions[0];
    if (pick) addByPick(pick);
  }

  function chooseMode(value: StockMode) {
    // Arti angkanya berbeda antara jumlah keluar/masuk dan hasil hitung.
    if ((value === "count") !== (mode === "count")) setLines((current) => current.map((l) => ({ ...l, amount: "" })));
    setMode(value);
    setReason(null);
    setAttempted(false);
    touch();
  }

  const reasonError = attempted && !reason ? "Pilih alasan." : null;
  const noteError = attempted && reason === OTHER_REASON && !note.trim() ? "Tulis alasannya." : null;

  function requestSave() {
    if (saving) return;
    setAttempted(true);
    setServerError(null);
    if (entries.length === 0) return searchRef.current?.focus();
    if (entries.length > MAX_LINES) {
      return setServerError(`Maksimal ${MAX_LINES} barang sekali simpan. Kurangi daftarnya.`);
    }
    if (!reason) return reasonsRef.current?.querySelector("button")?.focus();
    if (reason === OTHER_REASON && !note.trim()) return noteRef.current?.focus();
    const broken = entries.find((e) => evaluate(e.row, mode, e.line.amount, true).error);
    if (broken) return amountRefs.current.get(broken.line.id)?.focus();
    const big = entries.filter(({ result }) => {
      const { current, next } = result;
      return (
        mode === "count" &&
        current > 0 &&
        next !== null &&
        (next === 0 || Math.abs(next - current) > current * BIG_CHANGE_RATIO)
      );
    }).length;
    if (big > 0) return setConfirmBig(big);
    void save();
  }

  async function save() {
    if (!reason) return;
    setConfirmBig(null);
    setSaving(true);
    const body = {
      outlet_id: outletId,
      reason: reasonText(reason, note),
      ...(isWasteReason(mode, reason) ? { movement_type: "waste" } : {}),
      lines: entries.map(({ row, result }) => ({
        item_id: row.item_id,
        variant_id: row.variant_id ?? undefined,
        ...(mode === "count"
          ? { new_quantity: result.parsed }
          : { delta: mode === "in" ? result.parsed : -result.parsed! }),
      })),
    };
    const payload = JSON.stringify(body);
    if (attemptRef.current?.payload !== payload) attemptRef.current = { payload, ref: newClientRef() };
    // Disimpan sebelum dikirim: muat ulang di tengah jalan tetap memakai key yang sama.
    storeDraft(outletId, { mode, reason, note, lines, attempt: attemptRef.current });
    try {
      const result = await apiClient.post<{ adjusted: number; replayed: boolean }>("/inventory/adjust-batch", {
        ...body,
        client_ref: attemptRef.current.ref,
      });
      storeDraft(outletId, null);
      toast.success(
        result.replayed
          ? "Penyesuaian ini sudah tersimpan sebelumnya."
          : result.adjusted
            ? `Stok ${result.adjusted} barang diperbarui.`
            : "Semua hitungan sama dengan stok sistem.",
      );
      router.push("/stock");
    } catch (err) {
      // Ditolak server (4xx) = pasti tidak ada yang tersimpan. Selain itu hasilnya belum pasti.
      if (err instanceof ApiError && err.status < 500) {
        setServerError(`${err.message}. Tidak ada barang yang disimpan.`);
        onReload();
      } else {
        setServerError(
          "Koneksi bermasalah, belum pasti tersimpan. Tekan simpan lagi tanpa mengubah isian — tidak akan tercatat dua kali.",
        );
      }
      setSaving(false);
    }
  }

  function clearAll() {
    setConfirmClear(false);
    setLines([]);
    setReason(null);
    setNote("");
    setAttempted(false);
    setServerError(null);
    attemptRef.current = null;
  }

  const { field } = STOCK_MODES.find((m) => m.value === mode)!;
  const actionLabel =
    entries.length === 0
      ? "Simpan stok"
      : mode === "in"
        ? `Tambah stok ${entries.length} barang`
        : mode === "out"
          ? `Kurangi stok ${entries.length} barang`
          : `Simpan hitungan ${entries.length} barang`;

  return (
    <>
      <form
        noValidate
        // Desktop: jenis & alasan di kiri, daftar barang di kanan.
        className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[24rem_minmax(0,1fr)]"
        onSubmit={(e) => {
          e.preventDefault();
          requestSave();
        }}
      >
        <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5 xl:sticky xl:top-4">
          {/* Di kolom kiri yang sempit, ikon disembunyikan supaya label tidak patah. */}
          <div className="sm:max-w-md xl:[&_svg]:hidden">
            <ModeSwitch value={mode} onChange={chooseMode} />
          </div>
          <ReasonPicker
            ref={reasonsRef}
            mode={mode}
            value={reason}
            error={reasonError}
            onChange={(r) => {
              setReason(r);
              touch();
              if (r === OTHER_REASON) requestAnimationFrame(() => noteRef.current?.focus());
            }}
          />
          <div className="flex flex-col gap-1.5 sm:max-w-md">
            <Label htmlFor="bulk-note">
              {reason === OTHER_REASON ? "Tulis alasan" : "Catatan"}
              {reason !== OTHER_REASON && <span className="font-normal text-muted-foreground"> (opsional)</span>}
            </Label>
            <Input
              id="bulk-note"
              ref={noteRef}
              value={note}
              maxLength={150}
              onChange={(e) => {
                setNote(e.target.value);
                touch();
              }}
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
              aria-invalid={!!noteError}
              className={cn(noteError && "border-destructive")}
            />
            {noteError && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {noteError}
              </p>
            )}
          </div>
        </section>

        <section aria-label="Daftar barang" className="min-w-0 rounded-2xl border border-border bg-card">
          <div className="relative p-3 sm:p-4">
            <ScanLine
              aria-hidden
              className="pointer-events-none absolute left-6 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground sm:left-7"
            />
            <input
              ref={searchRef}
              type="search"
              role="combobox"
              aria-expanded={suggestions.length > 0}
              aria-controls="bulk-suggestions"
              aria-label="Scan barcode atau cari barang"
              placeholder="Scan barcode, atau ketik nama / SKU lalu Enter"
              autoComplete="off"
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlight(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  submitQuery();
                } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const step = e.key === "ArrowDown" ? 1 : -1;
                  setHighlight((h) => (suggestions.length ? (h + step + suggestions.length) % suggestions.length : 0));
                } else if (e.key === "Escape") {
                  setQuery("");
                }
              }}
              className="h-11 w-full rounded-xl border border-input bg-card pl-10 pr-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
            />
            {words.length > 0 && (
              <ul
                id="bulk-suggestions"
                role="listbox"
                aria-label="Hasil pencarian"
                className="absolute inset-x-3 top-full z-20 -mt-2 max-h-72 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-lg sm:inset-x-4"
              >
                {suggestions.length === 0 ? (
                  <li className="px-3 py-4 text-center text-sm text-muted-foreground">
                    Barang tidak ditemukan di stok outlet ini.
                  </li>
                ) : (
                  suggestions.map((r, i) => (
                    <li
                      key={r.id}
                      role="option"
                      aria-selected={i === highlight}
                      onMouseEnter={() => setHighlight(i)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        addByPick(r);
                      }}
                      className={cn(
                        "flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm",
                        i === highlight && "bg-muted",
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{rowName(r)}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {r.sku || "Tanpa SKU"}
                          {listed.has(r.id) && " · sudah di daftar"}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {withUnit(Number(r.quantity_on_hand), r.unit_symbol)}
                      </span>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>

          {entries.length === 0 ? (
            <div className="border-t border-border p-4">
              <EmptyState
                icon={PackageSearch}
                title="Belum ada barang di daftar"
                description="Scan barcode (tiap scan menambah 1) atau cari barang lalu isi jumlahnya."
              />
            </div>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {entries.map(({ line, row, result }) => (
                <li
                  key={line.id}
                  className="grid grid-cols-[minmax(0,1fr)_7rem_2.5rem] items-start gap-x-3 gap-y-1 px-3 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_7rem_10rem_2.5rem] sm:px-4"
                >
                  <label htmlFor={`bulk-${line.id}`} className="min-w-0 self-center">
                    <span className="block truncate font-medium">{rowName(row)}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      Stok {withUnit(result.current, row.unit_symbol)}
                      {row.sku && ` · ${row.sku}`}
                    </span>
                  </label>
                  <Input
                    id={`bulk-${line.id}`}
                    ref={(el) => {
                      if (el) amountRefs.current.set(line.id, el);
                      else amountRefs.current.delete(line.id);
                    }}
                    inputMode={row.allow_decimal ? "decimal" : "numeric"}
                    autoComplete="off"
                    placeholder="0"
                    aria-label={`${field} ${rowName(row)}`}
                    aria-invalid={!!result.error}
                    value={line.amount}
                    onChange={(e) => {
                      touch();
                      const amount = e.target.value;
                      setLines((current) => current.map((l) => (l.id === line.id ? { ...l, amount } : l)));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        searchRef.current?.focus();
                      }
                    }}
                    className={cn("h-10 text-right font-semibold tabular-nums", result.error && "border-destructive")}
                  />
                  <span className="col-span-3 row-start-2 tabular-nums sm:col-span-1 sm:col-start-3 sm:row-start-1 sm:self-center sm:text-right">
                    {result.error ? (
                      <span role="alert" className="text-xs font-medium text-destructive">
                        {result.error}
                      </span>
                    ) : result.next === null ? (
                      <span className="hidden text-muted-foreground sm:inline">—</span>
                    ) : (
                      <>
                        <span className="text-muted-foreground">menjadi </span>
                        <span
                          className={cn(
                            "font-semibold",
                            result.next > result.current && "text-success",
                            result.next < result.current && "text-destructive",
                          )}
                        >
                          {withUnit(result.next, row.unit_symbol)}
                        </span>
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    aria-label={`Hapus ${rowName(row)} dari daftar`}
                    onClick={() => {
                      touch();
                      setLines((current) => current.filter((l) => l.id !== line.id));
                    }}
                    className="col-start-3 row-start-1 flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:col-start-4"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className="sticky bottom-3 z-10 flex flex-col gap-2 rounded-2xl border border-border bg-card p-3 shadow-lg sm:px-4 xl:col-span-2">
          {serverError && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {serverError}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
              {entries.length} barang · {filled} terisi
            </p>
            <div className="flex w-full gap-2 sm:w-auto">
              {entries.length > 0 && (
                <Button type="button" variant="outline" disabled={saving} onClick={() => setConfirmClear(true)}>
                  Kosongkan
                </Button>
              )}
              <Button type="submit" disabled={saving || entries.length === 0} className="flex-1 sm:flex-none">
                {saving ? "Menyimpan..." : actionLabel}
              </Button>
            </div>
          </div>
        </footer>
      </form>

      <ConfirmDialog
        open={confirmBig !== null}
        title="Perubahan stok besar"
        description={`${confirmBig} barang berubah lebih dari separuh stoknya atau menjadi 0. Pastikan hitungannya benar.`}
        confirmLabel="Ya, simpan"
        busy={saving}
        onConfirm={() => void save()}
        onClose={() => setConfirmBig(null)}
      />
      <ConfirmDialog
        open={confirmClear}
        title="Kosongkan daftar?"
        description="Semua barang dan angka yang belum disimpan akan dihapus."
        confirmLabel="Kosongkan"
        destructive
        onConfirm={clearAll}
        onClose={() => setConfirmClear(false)}
      />
    </>
  );
}
