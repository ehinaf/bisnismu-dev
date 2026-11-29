"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Equal, Minus, Plus } from "lucide-react";
import { ReorderLevelEditor, StockHistory, StockSummary } from "@/components/stock/stock-adjust-side";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { apiClient, ApiError } from "@/lib/api-client";
import { decimal } from "@/lib/money";
import { formatQuantity, parseQuantity, quantityToInput } from "@/lib/stock";
import { toast } from "@/lib/stores/toast-store";
import { cn, newClientRef } from "@/lib/utils";
import type { InventoryRow } from "@/lib/types";

// "in"/"out" mengirim delta (dihitung server di bawah kunci baris — penjualan
// yang terjadi bersamaan tidak tertimpa); "count" mengirim jumlah akhir hasil hitung.
export type StockMode = "in" | "out" | "count";

const OTHER = "Lainnya";
const CUSTOMER_RETURN = "Retur dari pembeli";
/** Barang keluar dengan alasan ini dicatat sebagai pergerakan "waste", bukan penyesuaian. */
const WASTE_REASONS = ["Rusak", "Kedaluwarsa"];

const MODES = [
  {
    value: "in" as StockMode,
    label: "Barang masuk",
    icon: Plus,
    field: "Jumlah masuk",
    reasons: ["Stok awal", "Bonus pemasok", "Produksi sendiri", CUSTOMER_RETURN, OTHER],
  },
  {
    value: "out" as StockMode,
    label: "Barang keluar",
    icon: Minus,
    field: "Jumlah keluar",
    reasons: ["Rusak", "Kedaluwarsa", "Hilang", "Dipakai sendiri", OTHER],
  },
  {
    value: "count" as StockMode,
    label: "Hitung ulang",
    icon: Equal,
    field: "Jumlah hasil hitung",
    reasons: ["Hasil hitung fisik", "Stok awal", "Koreksi salah input", OTHER],
  },
];

const QUICK_AMOUNTS = [1, 6, 12, 24];
const FORM_ID = "stock-adjust-form";
/** Hitung ulang yang mengubah lebih dari separuh stok (atau menjadi 0) dikonfirmasi dulu. */
const BIG_CHANGE_RATIO = 0.5;

export function StockAdjustDialog({
  row,
  nextRow,
  initialMode,
  outletId,
  onClose,
  onSaved,
  onReorderSaved,
}: {
  row: InventoryRow | null;
  /** Baris sesudahnya di daftar — tujuan "Simpan & lanjut". */
  nextRow: InventoryRow | null;
  /** Jenis penyesuaian saat dibuka; kosong = ditentukan dari stok (0 → hitung ulang). */
  initialMode?: StockMode;
  outletId: string;
  onClose: () => void;
  /** `mode` diteruskan supaya "Simpan & lanjut" tetap di jenis yang sama. */
  onSaved: (goNext: boolean, mode: StockMode) => void;
  onReorderSaved: () => void;
}) {
  const [mode, setMode] = useState<StockMode>("in");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [reorderLevel, setReorderLevel] = useState(0);
  const [reorderDraft, setReorderDraft] = useState<string | null>(null);
  // Setelah tombol simpan ditekan, semua kekurangan isian ditampilkan.
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmBig, setConfirmBig] = useState<{ goNext: boolean } | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  // Konfirmasi "Simpan & lanjut" tampil di dalam dialog: toast akan menutupi tombolnya.
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const reasonsRef = useRef<HTMLDivElement>(null);
  // Idempotency key per isi kiriman: dipakai ulang selama isinya sama, jadi
  // menekan Simpan lagi setelah koneksi putus tidak mencatat dua kali.
  const attemptRef = useRef<{ payload: string; ref: string } | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);

  useEffect(() => {
    if (!row) return setLastSaved(null);
    setMode(initialMode ?? (Number(row.quantity_on_hand) === 0 ? "count" : "in"));
    attemptRef.current = null;
    setAmount("");
    setReason(null);
    setNote("");
    setReorderLevel(Number(row.reorder_level));
    setReorderDraft(null);
    setAttempted(false);
    setServerError(null);
    setSaving(false);
    setConfirmBig(null);
    setConfirmClose(false);
    // Sesudah Modal selesai mengatur fokusnya sendiri (StrictMode menjalankannya dua kali).
    const frame = requestAnimationFrame(() => amountRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [row, initialMode]);

  if (!row) return null;

  const current = Number(row.quantity_on_hand);
  const unit = row.unit_symbol;
  const withUnit = (value: number) => `${formatQuantity(value)}${unit ? ` ${unit}` : ""}`;
  const { field, reasons } = MODES.find((m) => m.value === mode)!;

  const isWaste = mode === "out" && reason !== null && WASTE_REASONS.includes(reason);

  const typed = amount.trim() !== "";
  const parsed = typed ? parseQuantity(amount) : Number.NaN;
  const readable = !Number.isNaN(parsed) && (row.allow_decimal || Number.isInteger(parsed));
  const next = !readable
    ? null
    : mode === "in"
      ? decimal(current).plus(parsed).toNumber()
      : mode === "out"
        ? decimal(current).minus(parsed).toNumber()
        : parsed;
  const validNext = next !== null && next >= 0 ? next : null;
  const change = validNext === null ? null : decimal(validNext).minus(current).toNumber();

  /** Masalah yang langsung terlihat saat mengetik. */
  function liveAmountError() {
    // "2," atau "1." masih diketik — jangan dulu dimarahi.
    if (!typed || (!attempted && /[.,]$/.test(amount.trim()))) return null;
    if (Number.isNaN(parsed)) return "Angka tidak terbaca. Contoh: 1.000 atau 2,5.";
    if (!readable) return `Satuan ${unit ?? "ini"} tidak boleh pecahan.`;
    if (mode === "out" && parsed > current) return `Stok hanya ${withUnit(current)}.`;
    if (next !== null && next < 0) return "Stok tidak boleh minus.";
    return null;
  }

  /** Masalah yang baru relevan saat menyimpan. */
  function submitAmountError() {
    if (!typed) return "Isi jumlahnya.";
    if (mode !== "count" && parsed === 0) return "Jumlah harus lebih dari 0.";
    if (mode === "count" && parsed === current) return "Sama dengan stok sistem, tidak ada yang perlu disimpan.";
    return null;
  }

  const amountError = liveAmountError() ?? (attempted ? submitAmountError() : null);
  const reasonError = attempted && !reason ? "Pilih alasan." : null;
  const noteError = attempted && reason === OTHER && !note.trim() ? "Tulis alasannya." : null;
  const reorderDirty = reorderDraft !== null && reorderDraft.trim() !== quantityToInput(reorderLevel);
  const dirty = typed || reason !== null || note.trim() !== "" || reorderDirty;

  const actionLabel =
    validNext === null || submitAmountError() || liveAmountError()
      ? "Simpan stok"
      : mode === "in"
        ? `Tambah ${withUnit(parsed)}`
        : mode === "out"
          ? `Kurangi ${withUnit(parsed)}`
          : `Set stok jadi ${withUnit(parsed)}`;

  function chooseMode(value: StockMode) {
    // Arti angkanya berbeda antara jumlah keluar/masuk dan hasil hitung.
    if ((value === "count") !== (mode === "count")) setAmount("");
    setMode(value);
    setReason(null);
    setAttempted(false);
    setServerError(null);
  }

  function changeAmount(value: string) {
    setAmount(value);
    setServerError(null);
  }

  function addAmount(step: number) {
    const base = Number.isNaN(parsed) ? (mode === "count" ? current : 0) : parsed;
    changeAmount(quantityToInput(Math.max(0, decimal(base).plus(step).toNumber())));
  }

  function requestSave(goNext: boolean) {
    if (saving) return;
    setAttempted(true);
    setServerError(null);
    if (liveAmountError() || submitAmountError() || Number.isNaN(parsed)) return amountRef.current?.focus();
    if (!reason) return reasonsRef.current?.querySelector("button")?.focus();
    if (reason === OTHER && !note.trim()) return noteRef.current?.focus();
    if (reorderDirty) return setServerError("Simpan atau batalkan dulu perubahan batas minimum.");
    if (mode === "count" && current > 0 && (parsed === 0 || Math.abs(parsed - current) > current * BIG_CHANGE_RATIO)) {
      return setConfirmBig({ goNext });
    }
    void save(goNext);
  }

  async function save(goNext: boolean) {
    if (!row || !reason) return;
    setConfirmBig(null);
    setSaving(true);
    const detail = note.trim();
    const body = {
      outlet_id: outletId,
      item_id: row.item_id,
      variant_id: row.variant_id ?? undefined,
      ...(mode === "count" ? { new_quantity: parsed } : { delta: mode === "in" ? parsed : -parsed }),
      ...(isWaste ? { movement_type: "waste" } : {}),
      reason: reason === OTHER ? detail : detail ? `${reason} — ${detail}` : reason,
    };
    const payload = JSON.stringify(body);
    if (attemptRef.current?.payload !== payload) attemptRef.current = { payload, ref: newClientRef() };
    try {
      const saved = await apiClient.post<{ quantity_on_hand: string }>("/inventory/adjust", {
        ...body,
        client_ref: attemptRef.current.ref,
      });
      attemptRef.current = null;
      const name = `${row.item_name}${row.variant_name ? ` (${row.variant_name})` : ""}`;
      const message = `Stok ${name} sekarang ${withUnit(Number(saved.quantity_on_hand))}.`;
      if (goNext && nextRow) setLastSaved(message);
      else toast.success(message);
      setSaving(false);
      onSaved(goNext, mode);
    } catch (err) {
      // Ditolak server (4xx) = pasti tidak tersimpan. Selain itu hasilnya belum pasti.
      if (err instanceof ApiError && err.status < 500) {
        setServerError(err.message);
      } else {
        setServerError(
          "Koneksi bermasalah, belum pasti tersimpan. Tekan simpan lagi tanpa mengubah isian dan tanpa menutup jendela ini — tidak akan tercatat dua kali.",
        );
        setHistoryVersion((v) => v + 1);
      }
      setSaving(false);
    }
  }

  function requestClose() {
    if (saving) return;
    if (dirty) setConfirmClose(true);
    else onClose();
  }

  const summary = { current, next: validNext, change, reorderLevel, unit };

  return (
    <>
      <Modal
        open
        onClose={requestClose}
        title="Sesuaikan Stok"
        description={[row.item_name, row.variant_name, row.sku && `SKU ${row.sku}`].filter(Boolean).join(" · ")}
        className="sm:max-w-3xl"
        bodyClassName="flex flex-col overflow-hidden p-0"
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain md:grid md:grid-cols-[minmax(0,1fr)_17rem]">
          <form
            id={FORM_ID}
            noValidate
            className="flex flex-col gap-5 p-5"
            onSubmit={(e) => {
              e.preventDefault();
              requestSave(false);
            }}
          >
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Jenis penyesuaian">
              {MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  aria-pressed={mode === m.value}
                  onClick={() => chooseMode(m.value)}
                  className={cn(
                    "flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-1 text-center text-sm font-medium leading-tight transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    mode === m.value ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <m.icon aria-hidden className="hidden h-4 w-4 shrink-0 sm:block" />
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="stock-amount">
                {field}
                {unit && ` (${unit})`}
              </Label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 w-12 shrink-0 rounded-xl p-0"
                  aria-label="Kurangi 1"
                  onClick={() => addAmount(-1)}
                >
                  <Minus className="h-5 w-5" />
                </Button>
                <Input
                  id="stock-amount"
                  ref={amountRef}
                  inputMode={row.allow_decimal ? "decimal" : "numeric"}
                  autoComplete="off"
                  placeholder="0"
                  value={amount}
                  onChange={(e) => changeAmount(e.target.value)}
                  aria-invalid={!!amountError}
                  aria-describedby={amountError ? "stock-amount-error" : undefined}
                  className={cn(
                    "h-12 min-w-0 rounded-xl text-center text-xl font-semibold tabular-nums",
                    amountError && "border-destructive",
                  )}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 w-12 shrink-0 rounded-xl p-0"
                  aria-label="Tambah 1"
                  onClick={() => addAmount(1)}
                >
                  <Plus className="h-5 w-5" />
                </Button>
              </div>
              {mode !== "count" && (
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tambah cepat">
                  {QUICK_AMOUNTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => addAmount(q)}
                      className="h-9 min-w-14 rounded-lg border border-border px-3 text-sm font-medium tabular-nums transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      +{q}
                    </button>
                  ))}
                </div>
              )}
              {amountError ? (
                <p id="stock-amount-error" role="alert" className="text-xs font-medium text-destructive">
                  {amountError}
                </p>
              ) : (
                mode === "count" &&
                change !== null && (
                  <p className="text-xs text-muted-foreground" aria-live="polite">
                    {change === 0 ? (
                      "Sama dengan stok sistem."
                    ) : (
                      <>
                        Selisih{" "}
                        <span className={cn("font-semibold", change < 0 ? "text-destructive" : "text-success")}>
                          {change > 0 ? "lebih" : "kurang"} {withUnit(Math.abs(change))}
                        </span>{" "}
                        dari stok sistem.
                      </>
                    )}
                  </p>
                )
              )}
              {mode === "in" && (
                <p className="text-xs text-muted-foreground">
                  Beli dari pemasok?{" "}
                  <Link href="/purchases" className="font-medium text-primary hover:underline">
                    Catat di Pembelian
                  </Link>{" "}
                  supaya pemasok dan biayanya tercatat.
                </p>
              )}
            </div>

            <StockSummary {...summary} compact />

            <div className="flex flex-col gap-2">
              <span id="stock-reason-label" className="text-sm font-medium">
                Alasan
              </span>
              <div ref={reasonsRef} className="flex flex-wrap gap-1.5" role="group" aria-labelledby="stock-reason-label">
                {reasons.map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={reason === r}
                    onClick={() => {
                      setReason(r);
                      setServerError(null);
                      if (r === OTHER) requestAnimationFrame(() => noteRef.current?.focus());
                    }}
                    className={cn(
                      "h-9 rounded-full border px-3.5 text-sm font-medium transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      reason === r
                        ? "border-primary bg-primary/10 text-primary"
                        : cn("hover:bg-accent", reasonError ? "border-destructive/60" : "border-border"),
                    )}
                  >
                    {r}
                  </button>
                ))}
              </div>
              {reasonError && (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {reasonError}
                </p>
              )}
              {isWaste && <p className="text-xs text-muted-foreground">Dicatat sebagai barang rusak/terbuang.</p>}
              {reason === CUSTOMER_RETURN && (
                <p className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-foreground">
                  Pembatalan dan refund sudah mengembalikan stok otomatis. Catat di sini hanya bila barang kembali tanpa
                  lewat keduanya.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="stock-note">
                {reason === OTHER ? "Tulis alasan" : "Catatan"}
                {reason !== OTHER && <span className="font-normal text-muted-foreground"> (opsional)</span>}
              </Label>
              <Input
                id="stock-note"
                ref={noteRef}
                value={note}
                maxLength={150}
                onChange={(e) => setNote(e.target.value)}
                aria-invalid={!!noteError}
                aria-describedby={noteError ? "stock-note-error" : undefined}
                className={cn(noteError && "border-destructive")}
              />
              {noteError && (
                <p id="stock-note-error" role="alert" className="text-xs font-medium text-destructive">
                  {noteError}
                </p>
              )}
            </div>
          </form>

          <aside className="flex flex-col gap-4 border-t border-border bg-muted/30 p-5 md:border-l md:border-t-0">
            <StockSummary {...summary} />
            <div className="md:border-t md:border-border md:pt-4">
              <ReorderLevelEditor
                key={row.id}
                row={row}
                outletId={outletId}
                level={reorderLevel}
                draft={reorderDraft}
                onDraftChange={(draft) => {
                  setReorderDraft(draft);
                  setServerError(null);
                }}
                onSaved={(level) => {
                  setReorderLevel(level);
                  onReorderSaved();
                }}
              />
            </div>
            <div className="border-t border-border pt-3 md:pt-4">
              <StockHistory key={`${row.id}-${historyVersion}`} row={row} outletId={outletId} />
            </div>
          </aside>
        </div>

        <footer className="flex shrink-0 flex-col gap-2 border-t border-border px-5 py-3">
          {lastSaved && (
            <p role="status" className="flex items-center gap-2 text-sm text-success">
              <CheckCircle2 aria-hidden className="h-4 w-4 shrink-0" />
              {lastSaved}
            </p>
          )}
          {serverError && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {serverError}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {nextRow && (
              <p className="mr-auto hidden min-w-0 max-w-[14rem] truncate text-xs text-muted-foreground md:block">
                Berikutnya: {nextRow.item_name}
                {nextRow.variant_name && ` · ${nextRow.variant_name}`}
              </p>
            )}
            <Button type="button" variant="outline" onClick={requestClose}>
              Batal
            </Button>
            {nextRow && (
              <Button type="button" variant="outline" disabled={saving} onClick={() => requestSave(true)}>
                Simpan &amp; lanjut
              </Button>
            )}
            <Button type="submit" form={FORM_ID} disabled={saving} className="w-full tabular-nums sm:w-auto">
              {saving ? "Menyimpan..." : actionLabel}
            </Button>
          </div>
        </footer>
      </Modal>

      <ConfirmDialog
        open={!!confirmBig}
        title="Perubahan stok besar"
        description={`Stok ${row.item_name} akan berubah dari ${withUnit(current)} menjadi ${withUnit(parsed || 0)}. Pastikan hitungannya benar.`}
        confirmLabel="Ya, simpan"
        busy={saving}
        onConfirm={() => confirmBig && void save(confirmBig.goNext)}
        onClose={() => setConfirmBig(null)}
      />
      <ConfirmDialog
        open={confirmClose}
        title="Buang isian?"
        description="Penyesuaian stok ini belum disimpan."
        confirmLabel="Buang"
        destructive
        onConfirm={onClose}
        onClose={() => setConfirmClose(false)}
      />
    </>
  );
}
