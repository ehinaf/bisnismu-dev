"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Plus, ReceiptText, SearchX } from "lucide-react";
import { CategoryManagerModal } from "@/components/expenses/category-manager-modal";
import { CategoryPanel } from "@/components/expenses/category-panel";
import { ExpenseFormModal, type ExpenseDraft } from "@/components/expenses/expense-form-modal";
import { ExpenseList } from "@/components/expenses/expense-list";
import { DeltaBadge } from "@/components/reports/delta-badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTableSkeleton, ResultCount } from "@/components/ui/data-table";
import { DATE_PRESETS, DateRangeFilter, rangeDays, rangeLabel, type DateRange } from "@/components/ui/date-range";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { RowMenu } from "@/components/ui/row-menu";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { apiClient, ApiError } from "@/lib/api-client";
import { daysAgoIso, todayIso } from "@/lib/dates";
import { saveBlob } from "@/lib/download";
import {
  categoryKey,
  categoryName,
  expenseDay,
  expenseTitle,
  sortExpenses,
  summarizeByCategory,
  type ExpenseSort,
} from "@/lib/expenses";
import { formatCurrency, formatPercent } from "@/lib/format";
import { useCashdrawerStore } from "@/lib/hooks/use-cashdrawer";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { addMoney, decimal, roundRupiah } from "@/lib/money";
import { compare, previousRange, share } from "@/lib/reports";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import type { Expense, ExpenseCategory } from "@/lib/types";

const PRESETS = [DATE_PRESETS.today, DATE_PRESETS.week, DATE_PRESETS.thisMonth, DATE_PRESETS.lastMonth];
/** Jendela riwayat untuk urutan kategori & isian cepat di form. */
const HISTORY_DAYS = 90;

const emptyDraft = (): ExpenseDraft => ({
  id: null,
  expense_date: todayIso(),
  category_id: "",
  amount: 0,
  description: "",
});

/** Dampak penghapusan pada catatan kas laci, untuk dialog konfirmasi. */
function drawerNote({ drawer }: Expense) {
  if (!drawer) return "Kas Keluar yang dicatat manual di laci tidak ikut terhapus.";
  if (!drawer.shift_open) return "Shift laci saat itu sudah ditutup, jadi catatan kasnya tidak diubah.";
  return `${formatCurrency(drawer.amount)} dikembalikan ke catatan laci shift ini.`;
}

// Pengeluaran dicatat per outlet aktif — laporan laba/rugi outlet hanya
// menghitung pengeluaran yang tercatat di outlet tersebut.
export default function ExpensesPage() {
  const ready = useManagementGuard();
  const outlet = useActiveOutlet();
  const [range, setRange] = useState<DateRange>(() => DATE_PRESETS.thisMonth.range());
  const [expenses, setExpenses] = useState<Expense[]>([]);
  /** null = pembanding gagal dimuat. */
  const [previous, setPrevious] = useState<Expense[] | null>(null);
  const [history, setHistory] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExpenseDraft | null>(null);
  const [managing, setManaging] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<ExpenseSort>("newest");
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
    const fetchRange = ({ from, to }: DateRange) =>
      apiClient.get<Expense[]>(`/expenses?outlet_id=${outlet.id}&from=${from}&to=${to}`);
    try {
      const [rows, before, recent] = await Promise.all([
        fetchRange(range),
        fetchRange(previousRange(range)).catch(() => null),
        fetchRange({ from: daysAgoIso(HISTORY_DAYS), to: todayIso() }).catch(() => []),
      ]);
      if (request !== latest.current) return;
      setExpenses(rows);
      setPrevious(before);
      setHistory(recent);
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

  const stats = useMemo(
    () => ({
      total: addMoney(...expenses.map((e) => e.amount)),
      byCategory: summarizeByCategory(expenses),
    }),
    [expenses],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = expenses.filter((e) => {
      if (category !== "all" && categoryKey(e) !== category) return false;
      return !q || [categoryName(e), e.description].some((v) => v?.toLowerCase().includes(q));
    });
    return sortExpenses(matched, sort);
  }, [expenses, query, category, sort]);

  const filtered = query.trim() !== "" || category !== "all";
  function resetFilters() {
    setQuery("");
    setCategory("all");
  }

  function changeRange(next: DateRange) {
    setRange(next);
    resetFilters();
  }

  function openEdit(e: Expense) {
    setDraft({
      id: e.id,
      expense_date: expenseDay(e),
      category_id: e.category_id ?? "",
      amount: Number(e.amount),
      description: e.description ?? "",
      creator: e.creator?.name,
      has_receipt: e.has_receipt,
      drawer: e.drawer,
      is_commission: e.is_commission,
    });
  }

  /** Biaya rutin (sewa, listrik): salin isinya, tanggal hari ini. */
  function openRepeat(e: Expense) {
    setDraft({
      ...emptyDraft(),
      category_id: e.category_id ?? "",
      amount: Number(e.amount),
      description: e.description ?? "",
    });
  }

  const openCreate = () => setDraft(emptyDraft());

  function upsertCategory(saved: ExpenseCategory) {
    setCategories((prev) =>
      [...prev.filter((c) => c.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)),
    );
  }

  function handleSaved(saved: Expense) {
    const day = expenseDay(saved);
    const amount = formatCurrency(saved.amount);
    const outside = day < range.from || day > range.to;
    toast.success(
      `Pengeluaran ${amount} ${draft?.id ? "diperbarui" : "dicatat"}.${
        outside ? ` Tanggal ${rangeLabel({ from: day, to: day })} di luar periode yang tampil.` : ""
      }`,
    );
    void load();
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/expenses/${pendingDelete.id}`);
      toast.success(`Pengeluaran ${formatCurrency(pendingDelete.amount)} dihapus.`);
      setPendingDelete(null);
      setDraft(null);
      if (pendingDelete.drawer && outlet) void useCashdrawerStore.getState().refresh(outlet.id);
      // Kategori yang jadi kosong hilang dari filter — jangan biarkan daftar tersaring ke sana.
      setCategory("all");
      void load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menghapus pengeluaran.");
    } finally {
      setDeleting(false);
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
  const before = previousRange(range);
  const previousTotal = previous ? addMoney(...previous.map((e) => e.amount)) : 0;

  return (
    <Page width="full">
      <PageHeader
        title="Pengeluaran"
        description={`${outlet ? `${outlet.name} — ` : ""}biaya operasional yang mengurangi laba bersih di Laporan`}
        action={
          <>
            <RowMenu
              label="Menu pengeluaran"
              trigger={
                <>
                  {exporting ? "Mengekspor..." : "Lainnya"} <ChevronDown aria-hidden className="h-4 w-4" />
                </>
              }
              items={[
                { label: "Kelola kategori", onSelect: () => setManaging(true) },
                ...(expenses.length > 0 && !exporting
                  ? [{ label: "Ekspor CSV periode ini", onSelect: () => void handleExport() }]
                  : []),
              ]}
            />
            <Button disabled={!outlet} onClick={openCreate}>
              <Plus className="h-4 w-4" /> Catat Pengeluaran
            </Button>
          </>
        }
      />

      <DateRangeFilter idPrefix="expense" value={range} onChange={changeRange} presets={PRESETS} />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <>
          <SkeletonStatCards count={3} className="lg:grid-cols-3" />
          <DataTableSkeleton label="Memuat pengeluaran" />
        </>
      ) : expenses.length === 0 ? (
        !error && (
          <EmptyState
            icon={ReceiptText}
            title={`Belum ada pengeluaran · ${rangeLabel(range)}`}
            description={
              previousTotal > 0
                ? `Periode sebelumnya (${rangeLabel(before)}) tercatat ${formatCurrency(previousTotal)}.`
                : "Catat biaya seperti listrik, sewa, gas, atau belanja bahan supaya laba bersih akurat."
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" /> Catat pengeluaran
                </Button>
                {previousTotal > 0 && (
                  <Button size="sm" variant="outline" onClick={() => changeRange(before)}>
                    Lihat periode sebelumnya
                  </Button>
                )}
              </div>
            }
          />
        )
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <div className="col-span-2 grid lg:col-span-1">
              <StatCard
                label="Total pengeluaran"
                value={formatCurrency(stats.total)}
                badge={
                  previousTotal > 0 ? (
                    <DeltaBadge delta={compare(stats.total, previousTotal, { higherIsBetter: false })} />
                  ) : undefined
                }
                hint={
                  previousTotal > 0
                    ? `Dibanding ${formatCurrency(previousTotal)} pada ${rangeLabel(before)}`
                    : rangeLabel(range)
                }
              />
            </div>
            <StatCard
              label="Rata-rata per hari"
              value={formatCurrency(roundRupiah(decimal(stats.total).dividedBy(dayCount)))}
              hint={`${expenses.length} catatan dalam ${dayCount} hari`}
            />
            <StatCard
              label="Kategori terbesar"
              value={top.name}
              hint={`${formatCurrency(top.total)} · ${formatPercent(share(top.total, stats.total))} dari total`}
              active={category === top.key}
              onClick={() => setCategory(category === top.key ? "all" : top.key)}
            />
          </div>

          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="order-2 flex min-w-0 flex-col gap-3 xl:order-1">
              <div className="flex flex-col gap-3 sm:flex-row">
                <SearchInput
                  value={query}
                  onChange={setQuery}
                  label="Cari pengeluaran"
                  placeholder="Cari keterangan atau kategori…"
                  className="flex-1"
                />
                <div className="grid grid-cols-2 gap-3 sm:flex">
                  <Select
                    aria-label="Filter kategori"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="h-10 rounded-xl sm:w-48"
                  >
                    <option value="all">Semua kategori</option>
                    {stats.byCategory.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                  <Select
                    aria-label="Urutkan"
                    value={sort}
                    onChange={(e) => setSort(e.target.value as ExpenseSort)}
                    className="h-10 rounded-xl sm:w-40"
                  >
                    <option value="newest">Terbaru</option>
                    <option value="oldest">Terlama</option>
                    <option value="largest">Terbesar</option>
                  </Select>
                </div>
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
                <ExpenseList
                  expenses={visible}
                  onEdit={openEdit}
                  onRepeat={openRepeat}
                  onDelete={setPendingDelete}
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
                />
              )}
            </div>

            <CategoryPanel
              categories={stats.byCategory}
              total={stats.total}
              active={category}
              onSelect={setCategory}
              className="order-1 xl:order-2"
            />
          </div>
        </>
      )}

      {draft && outlet && (
        <ExpenseFormModal
          draft={draft}
          outlet={outlet}
          categories={categories}
          history={history}
          onCategoryCreated={upsertCategory}
          onSaved={handleSaved}
          onDelete={() => setPendingDelete(expenses.find((e) => e.id === draft.id) ?? null)}
          onClose={() => setDraft(null)}
        />
      )}
      {/* Dirender setelah form supaya tampil di atasnya. */}
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Hapus pengeluaran?"
        description={
          pendingDelete
            ? `"${expenseTitle(pendingDelete)}" sebesar ${formatCurrency(pendingDelete.amount)} tidak lagi dihitung di daftar dan laporan. ${drawerNote(pendingDelete)}`
            : ""
        }
        confirmLabel="Hapus"
        destructive
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setPendingDelete(null)}
      />
      {managing && (
        <CategoryManagerModal
          categories={categories}
          onClose={() => setManaging(false)}
          onSaved={(saved) => {
            upsertCategory(saved);
            void load();
          }}
        />
      )}
    </Page>
  );
}
