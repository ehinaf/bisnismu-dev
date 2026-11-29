"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Pencil, Plus, ReceiptText, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ListCard, ResultCount } from "@/components/ui/data-table";
import { DATE_PRESETS, DateRangeFilter, rangeDays, rangeLabel, type DateRange } from "@/components/ui/date-range";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { SkeletonRegion, SkeletonRows, SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { apiClient, ApiError } from "@/lib/api-client";
import { categoryColor } from "@/lib/category-colors";
import { todayIso } from "@/lib/dates";
import { saveBlob } from "@/lib/download";
import { formatCurrency, formatPercent } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { addMoney, decimal, roundRupiah } from "@/lib/money";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { Expense, ExpenseCategory } from "@/lib/types";

const NEW_CATEGORY = "__new__";
const NO_CATEGORY = "Tanpa kategori";
const PRESETS = [DATE_PRESETS.today, DATE_PRESETS.week, DATE_PRESETS.thisMonth, DATE_PRESETS.lastMonth];

interface FormState {
  id: string | null;
  expense_date: string;
  category_id: string;
  new_category: string;
  amount: number;
  description: string;
}

const emptyForm = (): FormState => ({
  id: null,
  expense_date: todayIso(),
  category_id: "",
  new_category: "",
  amount: 0,
  description: "",
});

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" });

// Pengeluaran dicatat per outlet aktif — laporan laba/rugi outlet hanya
// menghitung pengeluaran yang tercatat di outlet tersebut.
export default function ExpensesPage() {
  const ready = useManagementGuard();
  const outlet = useActiveOutlet();
  const [range, setRange] = useState<DateRange>(() => DATE_PRESETS.thisMonth.range());
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const latest = useRef(0);

  useEffect(() => {
    if (!ready) return;
    apiClient
      .get<ExpenseCategory[]>("/expenses/categories")
      .then(setCategories)
      .catch(() => setCategories([]));
  }, [ready]);

  const load = useCallback(async () => {
    if (!outlet) return;
    const request = ++latest.current;
    setError(null);
    try {
      const rows = await apiClient.get<Expense[]>(`/expenses?outlet_id=${outlet.id}&from=${range.from}&to=${range.to}`);
      if (request === latest.current) setExpenses(rows);
    } catch (err) {
      if (request !== latest.current) return;
      setExpenses([]);
      setError(err instanceof ApiError ? err.message : "Gagal memuat pengeluaran.");
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [outlet, range]);

  useEffect(() => {
    if (!ready) return;
    setLoading(true);
    void load();
  }, [ready, load]);

  const categoryName = (e: Expense) => e.category?.name ?? NO_CATEGORY;

  const stats = useMemo(() => {
    const total = addMoney(...expenses.map((e) => e.amount));
    const groups = new Map<string, { id: string | null; amounts: string[] }>();
    for (const e of expenses) {
      const name = e.category?.name ?? NO_CATEGORY;
      const group = groups.get(name);
      if (group) group.amounts.push(e.amount);
      else groups.set(name, { id: e.category_id, amounts: [e.amount] });
    }
    const byCategory = [...groups]
      .map(([name, group]) => ({
        name,
        id: group.id,
        count: group.amounts.length,
        total: addMoney(...group.amounts),
      }))
      .sort((a, b) => b.total - a.total);
    return { total, byCategory };
  }, [expenses]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return expenses.filter((e) => {
      const name = e.category?.name ?? NO_CATEGORY;
      if (category !== "all" && name !== category) return false;
      return !q || [name, e.description].some((v) => v?.toLowerCase().includes(q));
    });
  }, [expenses, query, category]);

  // Server sudah urut tanggal terbaru → kelompokkan berurutan.
  const days = useMemo(() => {
    const groups = new Map<string, Expense[]>();
    for (const e of visible) {
      const day = e.expense_date.slice(0, 10);
      const group = groups.get(day);
      if (group) group.push(e);
      else groups.set(day, [e]);
    }
    return [...groups];
  }, [visible]);

  const filtered = query.trim() !== "" || category !== "all";
  function resetFilters() {
    setQuery("");
    setCategory("all");
  }

  function changeRange(next: DateRange) {
    setRange(next);
    resetFilters();
  }

  function openCreate() {
    setFormError(null);
    setForm({ ...emptyForm(), category_id: categories[0]?.id ?? (categories.length === 0 ? NEW_CATEGORY : "") });
  }

  function openEdit(e: Expense) {
    setFormError(null);
    setForm({
      id: e.id,
      expense_date: e.expense_date.slice(0, 10),
      category_id: e.category_id ?? "",
      new_category: "",
      amount: Number(e.amount),
      description: e.description ?? "",
    });
  }

  async function handleSubmit() {
    if (!form || !outlet) return;
    setFormError(null);
    if (form.amount <= 0) return setFormError("Nominal harus lebih dari 0.");
    if (!form.expense_date) return setFormError("Tanggal wajib diisi.");
    if (form.category_id === NEW_CATEGORY && !form.new_category.trim()) {
      return setFormError("Isi nama kategori baru.");
    }

    setSaving(true);
    try {
      let categoryId = form.category_id || undefined;
      if (form.category_id === NEW_CATEGORY) {
        const created = await apiClient.post<ExpenseCategory>("/expenses/categories", {
          name: form.new_category.trim(),
        });
        setCategories((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        // Simpan ulang setelah gagal tidak membuat kategori kembar.
        setForm({ ...form, category_id: created.id, new_category: "" });
        categoryId = created.id;
      }
      const body = {
        outlet_id: outlet.id,
        category_id: categoryId,
        amount: form.amount,
        description: form.description.trim() || undefined,
        expense_date: form.expense_date,
      };
      if (form.id) await apiClient.patch(`/expenses/${form.id}`, body);
      else await apiClient.post("/expenses", body);
      toast.success(form.id ? "Pengeluaran diperbarui." : `Pengeluaran ${formatCurrency(form.amount)} dicatat.`);
      setForm(null);
      void load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Gagal menyimpan pengeluaran.");
    } finally {
      setSaving(false);
    }
  }

  async function handleExport() {
    if (!outlet) return;
    setExporting(true);
    try {
      const blob = await apiClient.download(
        `/reports/expenses/export?outlet_id=${outlet.id}&from=${range.from}&to=${range.to}`,
      );
      saveBlob(blob, `pengeluaran-${range.from}_${range.to}.csv`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mengekspor CSV.");
    } finally {
      setExporting(false);
    }
  }

  if (!ready) return null;

  const dayCount = rangeDays(range);
  const top = stats.byCategory[0];

  return (
    <Page width="full">
      <PageHeader
        title="Pengeluaran"
        description={`${outlet ? `${outlet.name} — ` : ""}biaya operasional yang mengurangi laba bersih di Laporan`}
        action={
          <>
            <Button variant="outline" disabled={exporting || expenses.length === 0} onClick={() => void handleExport()}>
              <Download className="h-4 w-4" /> {exporting ? "Mengekspor..." : "Ekspor CSV"}
            </Button>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Catat Pengeluaran
            </Button>
          </>
        }
      />

      <DateRangeFilter idPrefix="expense" value={range} onChange={changeRange} presets={PRESETS} />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <>
          <SkeletonStatCards count={4} className="lg:grid-cols-4" />
          <SkeletonRegion label="Memuat pengeluaran" className="rounded-2xl border border-border bg-card">
            <SkeletonRows rows={6} leading />
          </SkeletonRegion>
        </>
      ) : expenses.length === 0 ? (
        !error && (
          <EmptyState
            icon={ReceiptText}
            title={`Belum ada pengeluaran · ${rangeLabel(range)}`}
            description="Catat biaya seperti listrik, sewa, gas, atau belanja bahan supaya laba bersih akurat."
            action={
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4" /> Catat pengeluaran
              </Button>
            }
          />
        )
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Total pengeluaran" value={formatCurrency(stats.total)} hint={rangeLabel(range)} />
            <StatCard label="Catatan" value={String(expenses.length)} hint={`Di ${stats.byCategory.length} kategori`} />
            <StatCard
              label="Rata-rata per hari"
              value={formatCurrency(roundRupiah(decimal(stats.total).dividedBy(dayCount)))}
              hint={`Dari ${dayCount} hari`}
            />
            <StatCard label="Kategori terbesar" value={top.name} hint={formatCurrency(top.total)} />
          </div>

          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="order-2 flex min-w-0 flex-col gap-3 xl:order-1">
              <div className="flex flex-col gap-3 sm:flex-row">
                <SearchInput
                  value={query}
                  onChange={setQuery}
                  label="Cari pengeluaran"
                  placeholder="Cari keterangan atau kategori…"
                  className="flex-1"
                />
                <Select
                  aria-label="Filter kategori"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-10 rounded-xl sm:w-56"
                >
                  <option value="all">Semua kategori</option>
                  {stats.byCategory.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>

              {visible.length === 0 ? (
                <EmptyState
                  icon={SearchX}
                  title="Tidak ada pengeluaran yang cocok"
                  action={
                    <Button size="sm" variant="outline" onClick={resetFilters}>
                      Reset filter
                    </Button>
                  }
                />
              ) : (
                <ListCard
                  label="Daftar pengeluaran"
                  footer={
                    <>
                      <ResultCount
                        shown={visible.length}
                        total={expenses.length}
                        noun="catatan"
                        onReset={filtered ? resetFilters : undefined}
                      />
                      <span>
                        {filtered ? "Total ditampilkan" : "Total"}{" "}
                        <span className="font-semibold tabular-nums text-foreground">
                          {formatCurrency(addMoney(...visible.map((e) => e.amount)))}
                        </span>
                      </span>
                    </>
                  }
                >
                  {days.map(([day, rows], index) => (
                    <section key={day}>
                      <h2
                        className={cn(
                          "flex justify-between gap-3 border-b border-border bg-muted/30 px-4 py-2 text-xs font-medium text-muted-foreground",
                          index === 0 ? "rounded-t-2xl" : "border-t",
                        )}
                      >
                        <span>{dayLabel(day)}</span>
                        <span className="tabular-nums">{formatCurrency(addMoney(...rows.map((e) => e.amount)))}</span>
                      </h2>
                      <ul className="divide-y divide-border">
                        {rows.map((e) => (
                          <li key={e.id}>
                            <button
                              type="button"
                              onClick={() => openEdit(e)}
                              aria-label={`Ubah pengeluaran ${categoryName(e)} ${formatCurrency(e.amount)}`}
                              className="group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
                            >
                              <span
                                aria-hidden
                                className="h-9 w-1 shrink-0 rounded-full bg-border"
                                style={{ backgroundColor: categoryColor(e.category_id) ?? undefined }}
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium">
                                  {e.description || categoryName(e)}
                                </span>
                                <span className="block truncate text-xs text-muted-foreground">{categoryName(e)}</span>
                              </span>
                              <span className="shrink-0 text-sm font-semibold tabular-nums">
                                {formatCurrency(e.amount)}
                              </span>
                              <Pencil
                                aria-hidden
                                className="h-4 w-4 shrink-0 text-muted-foreground opacity-60 group-hover:opacity-100"
                              />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </ListCard>
              )}
            </div>

            <section
              aria-label="Pengeluaran per kategori"
              className="order-1 rounded-2xl border border-border bg-card p-4 xl:order-2"
            >
              <h2 className="text-base font-semibold">Per kategori</h2>
              <p className="mb-3 text-xs text-muted-foreground">Klik untuk menyaring daftar</p>
              <ul className="flex flex-col gap-1">
                {stats.byCategory.map((c) => {
                  const percent = decimal(c.total).dividedBy(stats.total || 1).times(100).toDecimalPlaces(1).toNumber();
                  const active = category === c.name;
                  return (
                    <li key={c.name}>
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => setCategory(active ? "all" : c.name)}
                        className={cn(
                          "w-full rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          active ? "border-primary bg-primary/5" : "border-transparent hover:bg-muted/60",
                        )}
                      >
                        <span className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="truncate font-medium">{c.name}</span>
                          <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(c.total)}</span>
                        </span>
                        <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
                          <span
                            className="block h-full rounded-full bg-primary"
                            style={{ width: `${Math.max(0, percent)}%` }}
                          />
                        </span>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {c.count} catatan · {formatPercent(percent)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </>
      )}

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.id ? "Ubah Pengeluaran" : "Catat Pengeluaran"}
        description={outlet?.name}
      >
        {form && (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmit();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="expense-amount">Nominal (Rp)</Label>
              <MoneyInput
                id="expense-amount"
                autoFocus
                placeholder="0"
                className="h-12 text-lg font-semibold"
                value={form.amount}
                onValueChange={(amount) => setForm({ ...form, amount })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="expense-date">Tanggal</Label>
                <Input
                  id="expense-date"
                  type="date"
                  value={form.expense_date}
                  max={todayIso()}
                  onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="expense-category">Kategori</Label>
                <Select
                  id="expense-category"
                  value={form.category_id}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                >
                  <option value="">Tanpa kategori</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                  <option value={NEW_CATEGORY}>+ Kategori baru…</option>
                </Select>
              </div>
            </div>
            {form.category_id === NEW_CATEGORY && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="expense-new-category">Nama kategori baru</Label>
                <Input
                  id="expense-new-category"
                  placeholder="mis. Listrik, Sewa, Gas, Gaji"
                  maxLength={100}
                  value={form.new_category}
                  onChange={(e) => setForm({ ...form, new_category: e.target.value })}
                />
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="expense-description">Keterangan (opsional)</Label>
              <Input
                id="expense-description"
                placeholder="mis. Token listrik November"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
              Dibayar pakai uang laci? Catat juga sebagai Kas Keluar di menu Kas & Laci supaya saldo laci cocok saat
              tutup shift.
            </p>
            {formError && (
              <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {formError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setForm(null)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </Page>
  );
}
