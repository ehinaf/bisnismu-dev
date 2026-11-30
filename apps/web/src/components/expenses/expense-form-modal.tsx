"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ReceiptField } from "@/components/expenses/receipt-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { apiClient, ApiError } from "@/lib/api-client";
import { daysAgoIso, todayIso } from "@/lib/dates";
import { CATEGORY_TEMPLATES, findCategoryByName, orderByUsage, recentEntries } from "@/lib/expenses";
import { formatCurrency } from "@/lib/format";
import { useCashdrawer } from "@/lib/hooks/use-cashdrawer";
import { decimal } from "@/lib/money";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { Expense, ExpenseCategory } from "@/lib/types";

export interface ExpenseDraft {
  /** null = catatan baru. */
  id: string | null;
  expense_date: string;
  /** "" = tanpa kategori. */
  category_id: string;
  amount: number;
  description: string;
  creator?: string;
  has_receipt?: boolean;
  /** Terisi bila catatan lama dibayar dari laci. */
  drawer?: Expense["drawer"];
  /** Pembayaran komisi: nominal terkunci dan tidak bisa dihapus. */
  is_commission?: boolean;
}

const chip = (active: boolean) =>
  cn(
    "inline-flex min-h-9 items-center gap-1 rounded-full border px-3.5 text-sm font-medium transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    active
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
  );

export function ExpenseFormModal({
  draft,
  outlet,
  categories,
  history,
  onCategoryCreated,
  onSaved,
  onDelete,
  onClose,
}: {
  draft: ExpenseDraft;
  outlet: { id: string; name: string };
  categories: ExpenseCategory[];
  /** Catatan terakhir outlet ini — untuk urutan kategori & isian cepat. */
  history: Expense[];
  onCategoryCreated: (category: ExpenseCategory) => void;
  onSaved: (expense: Expense) => void;
  /** Hanya untuk catatan lama; induk yang meminta konfirmasi. */
  onDelete: () => void;
  onClose: () => void;
}) {
  const editing = draft.id !== null;
  const [amount, setAmount] = useState(draft.amount);
  const [date, setDate] = useState(draft.expense_date);
  const [categoryId, setCategoryId] = useState(draft.category_id);
  // null = kolom kategori baru tertutup.
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [description, setDescription] = useState(draft.description);
  const [errors, setErrors] = useState<{ amount?: string; date?: string; category?: string; form?: string }>({});
  const [saving, setSaving] = useState<"close" | "again" | null>(null);
  const [fromDrawer, setFromDrawer] = useState(false);
  const [receipt, setReceipt] = useState<Blob | null>(null);
  const [receiptRemoved, setReceiptRemoved] = useState(false);
  // Menaikkan kunci = kolom nota kembali kosong setelah "Simpan & catat lagi".
  const [round, setRound] = useState(0);
  const { session: drawer, refresh: refreshDrawer } = useCashdrawer();
  const amountRef = useRef<HTMLInputElement>(null);
  const newCategoryRef = useRef<HTMLInputElement>(null);

  // Urutan chip dikunci saat modal dibuka supaya tidak melompat setelah simpan.
  const [usage] = useState(() => history);
  const ordered = orderByUsage(categories, usage);
  const suggestions = !editing && categoryId ? recentEntries(history, categoryId) : [];
  const dateShortcuts = [
    { label: "Hari ini", value: todayIso() },
    { label: "Kemarin", value: daysAgoIso(1) },
  ];

  // requestAnimationFrame: autoFocus hilang di StrictMode (modal memfokus panel).
  const focusAmount = () => requestAnimationFrame(() => amountRef.current?.focus());
  useEffect(() => {
    const frame = requestAnimationFrame(() => amountRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  // Status laci bisa sudah berubah sejak terakhir dipantau.
  useEffect(() => {
    void refreshDrawer(outlet.id);
  }, [outlet.id, refreshDrawer]);
  const drawerBalance = drawer?.summary?.expected_balance;
  const overdraw = fromDrawer && drawerBalance !== undefined && decimal(amount).greaterThan(drawerBalance);

  /** Nota dikirim setelah catatannya tersimpan; gagal unggah tidak membatalkan catatan. */
  async function syncReceipt(saved: Expense) {
    const path = `/expenses/${saved.id}/receipt`;
    try {
      if (receipt) {
        const form = new FormData();
        form.append("file", receipt, "nota");
        return await apiClient.upload<Expense>(path, form);
      }
      if (receiptRemoved && draft.has_receipt) return await apiClient.delete<Expense>(path);
    } catch (err) {
      const reason = err instanceof ApiError ? ` ${err.message}` : "";
      toast.error(`Pengeluaran tersimpan, tapi foto nota gagal diperbarui.${reason} Buka catatannya untuk mencoba lagi.`);
    }
    return saved;
  }

  function pickCategory(id: string) {
    setCategoryId(categoryId === id ? "" : id);
    setNewCategory(null);
    setErrors((prev) => ({ ...prev, category: undefined }));
  }

  function openNewCategory(name: string) {
    setCategoryId("");
    setNewCategory(name);
    requestAnimationFrame(() => newCategoryRef.current?.focus());
  }

  async function save(again: boolean) {
    const next: typeof errors = {};
    if (amount <= 0) next.amount = "Nominal harus lebih dari 0.";
    if (!date) next.date = "Tanggal wajib diisi.";
    else if (date > todayIso()) next.date = "Tanggal tidak boleh di masa depan.";
    if (newCategory !== null && !newCategory.trim()) next.category = "Isi nama kategori baru.";
    setErrors(next);
    if (next.amount) amountRef.current?.focus();
    if (Object.keys(next).length > 0) return;

    setSaving(again ? "again" : "close");
    try {
      let category = categoryId;
      if (newCategory !== null) {
        let target = findCategoryByName(categories, newCategory);
        if (!target) {
          target = await apiClient.post<ExpenseCategory>("/expenses/categories", { name: newCategory.trim() });
          onCategoryCreated(target);
        }
        // Simpan ulang setelah gagal tidak membuat kategori kembar.
        category = target.id;
        setCategoryId(target.id);
        setNewCategory(null);
      }
      const fields = { amount, expense_date: date, description: description.trim() };
      const saved = editing
        ? // null & "" dikirim apa adanya supaya kategori/keterangan bisa dikosongkan.
          await apiClient.patch<Expense>(`/expenses/${draft.id}`, { ...fields, category_id: category || null })
        : await apiClient.post<Expense>("/expenses", {
            ...fields,
            outlet_id: outlet.id,
            category_id: category || undefined,
            paid_from_drawer: fromDrawer || undefined,
          });
      const result = await syncReceipt(saved);
      if (fromDrawer || draft.drawer) void refreshDrawer(outlet.id);
      onSaved(result);
      if (!again) return onClose();
      // Tanggal dipertahankan: biasanya mencatat beberapa nota dari hari yang sama.
      setAmount(0);
      setDescription("");
      setCategoryId("");
      setFromDrawer(false);
      setReceipt(null);
      setRound((n) => n + 1);
      focusAmount();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Gagal menyimpan pengeluaran.";
      setErrors({ form: message });
      toast.error(message);
    } finally {
      setSaving(null);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? "Ubah Pengeluaran" : "Catat Pengeluaran"}
      description={draft.creator ? `${outlet.name} · dicatat oleh ${draft.creator}` : outlet.name}
      className="sm:max-w-lg"
      bodyClassName="p-0"
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) void save(false);
        }}
      >
        <div className="flex flex-col gap-4 p-5">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="expense-amount">Nominal</Label>
            <div className="relative">
              <span
                aria-hidden
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg font-semibold text-muted-foreground"
              >
                Rp
              </span>
              <MoneyInput
                ref={amountRef}
                id="expense-amount"
                placeholder="0"
                disabled={draft.is_commission}
                aria-invalid={!!errors.amount}
                className={cn("h-14 pl-12 text-2xl font-semibold", errors.amount && "border-destructive")}
                value={amount}
                onValueChange={(value) => {
                  setAmount(value);
                  setErrors((prev) => ({ ...prev, amount: undefined }));
                }}
              />
            </div>
            <FieldError message={errors.amount} />
            {draft.is_commission && (
              <p className="text-xs text-muted-foreground">
                Dari pembayaran komisi — nominalnya terkunci dan catatan ini tidak bisa dihapus.
              </p>
            )}
          </div>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">Kategori</legend>
            <div className="flex flex-wrap gap-1.5">
              {ordered.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={categoryId === c.id}
                  onClick={() => pickCategory(c.id)}
                  className={chip(categoryId === c.id)}
                >
                  {c.name}
                </button>
              ))}
              {categories.length === 0 &&
                CATEGORY_TEMPLATES.map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={newCategory === name}
                    onClick={() => openNewCategory(name)}
                    className={chip(newCategory === name)}
                  >
                    {name}
                  </button>
                ))}
              <button
                type="button"
                aria-expanded={newCategory !== null}
                onClick={() => (newCategory === null ? openNewCategory("") : setNewCategory(null))}
                className={cn(chip(false), "border-dashed")}
              >
                <Plus aria-hidden className="h-3.5 w-3.5" /> Kategori baru
              </button>
            </div>
            {newCategory !== null ? (
              <Input
                ref={newCategoryRef}
                aria-label="Nama kategori baru"
                placeholder="Nama kategori baru"
                maxLength={100}
                value={newCategory}
                onChange={(e) => {
                  setNewCategory(e.target.value);
                  setErrors((prev) => ({ ...prev, category: undefined }));
                }}
              />
            ) : (
              !categoryId && (
                <p className="text-xs text-muted-foreground">Belum dipilih — disimpan sebagai Tanpa kategori.</p>
              )
            )}
            <FieldError message={errors.category} />
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="expense-description">Keterangan (opsional)</Label>
            <Input
              id="expense-description"
              placeholder="mis. Token listrik November"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            {suggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Pernah dicatat:</span>
                {suggestions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setDescription(s.description ?? "");
                      // Nominal yang sudah diketik tidak ditimpa.
                      if (amount <= 0) setAmount(Number(s.amount));
                      setErrors((prev) => ({ ...prev, amount: undefined }));
                    }}
                    className="rounded-lg border border-border px-2 py-1 text-left text-xs transition-colors hover:border-primary/40 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {s.description} <span className="text-muted-foreground">· {formatCurrency(s.amount)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="expense-date">Tanggal</Label>
            <div className="flex flex-wrap items-center gap-1.5">
              {dateShortcuts.map((d) => (
                <button
                  key={d.label}
                  type="button"
                  aria-pressed={date === d.value}
                  onClick={() => {
                    setDate(d.value);
                    setErrors((prev) => ({ ...prev, date: undefined }));
                  }}
                  className={chip(date === d.value)}
                >
                  {d.label}
                </button>
              ))}
              <Input
                id="expense-date"
                type="date"
                value={date}
                max={todayIso()}
                onChange={(e) => {
                  setDate(e.target.value);
                  setErrors((prev) => ({ ...prev, date: undefined }));
                }}
                className="w-44"
              />
            </div>
            <FieldError message={errors.date} />
          </div>

          {editing ? (
            <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
              {draft.is_commission
                ? draft.drawer
                  ? "Dibayar dari laci."
                  : "Tidak dibayar dari laci."
                : !draft.drawer
                ? "Dibayar pakai uang laci tapi belum tercatat? Catat sebagai Kas Keluar di menu Kas & Laci."
                : draft.drawer.shift_open
                  ? "Dibayar dari laci. Mengubah nominal menambah baris koreksi di kas shift ini."
                  : "Dibayar dari laci pada shift yang sudah ditutup. Mengubah nominal tidak mengubah catatan laci."}
            </p>
          ) : (
            <label
              className={cn(
                "flex items-start gap-3 rounded-xl border px-3 py-2.5",
                fromDrawer ? "border-primary bg-primary/5" : "border-border",
                drawer || fromDrawer ? "cursor-pointer" : "cursor-not-allowed",
              )}
            >
              <input
                type="checkbox"
                checked={fromDrawer}
                disabled={!drawer && !fromDrawer}
                onChange={(e) => setFromDrawer(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">Dibayar dari uang laci</span>
                <span className="block text-xs text-muted-foreground">
                  {drawer
                    ? "Sekaligus dicatat sebagai Kas Keluar di shift yang sedang terbuka."
                    : "Laci outlet ini belum dibuka — buka shift dulu untuk memakai pilihan ini."}
                </span>
                {overdraw && (
                  <span className="mt-1 block text-xs font-medium text-destructive">
                    Melebihi uang yang seharusnya ada di laci ({formatCurrency(drawerBalance)}).
                  </span>
                )}
              </span>
            </label>
          )}

          <ReceiptField
            key={round}
            savedPath={draft.has_receipt ? `/expenses/${draft.id}/receipt` : null}
            picked={receipt}
            removed={receiptRemoved}
            onPick={(blob) => {
              setReceipt(blob);
              setReceiptRemoved(false);
            }}
            onRemove={() => {
              // Membatalkan foto yang baru dipilih, atau melepas foto tersimpan.
              if (receipt) setReceipt(null);
              else setReceiptRemoved(true);
            }}
          />
          <FieldError message={errors.form} />
        </div>

        <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-card px-5 py-3">
          {editing && !draft.is_commission && (
            <Button
              type="button"
              variant="ghost"
              onClick={onDelete}
              className="mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 aria-hidden className="h-4 w-4" /> Hapus
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            className={editing && !draft.is_commission ? undefined : "mr-auto"}
          >
            Batal
          </Button>
          {!editing && (
            <Button type="button" variant="outline" disabled={saving !== null} onClick={() => void save(true)}>
              {saving === "again" ? "Menyimpan..." : "Simpan & catat lagi"}
            </Button>
          )}
          <Button type="submit" disabled={saving !== null}>
            {saving === "close" ? "Menyimpan..." : "Simpan"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}
