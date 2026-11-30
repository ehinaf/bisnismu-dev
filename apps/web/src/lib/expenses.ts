import { addMoney } from "@/lib/money";
import type { Expense, ExpenseCategory } from "@/lib/types";

export const NO_CATEGORY = "Tanpa kategori";
const NO_CATEGORY_KEY = "none";

/** Contoh untuk bisnis yang belum punya kategori sama sekali. */
export const CATEGORY_TEMPLATES = [
  "Listrik",
  "Air",
  "Sewa Tempat",
  "Gaji Karyawan",
  "Bahan Baku",
  "Transportasi",
  "Internet",
];

export const categoryKey = (e: Expense) => e.category_id ?? NO_CATEGORY_KEY;
export const categoryName = (e: Expense) => e.category?.name ?? NO_CATEGORY;
/** Judul baris: keterangan, atau nama kategori bila keterangan kosong. */
export const expenseTitle = (e: Expense) => e.description || categoryName(e);
/** Kolom DATE datang sebagai "2026-10-23T00:00:00.000Z". */
export const expenseDay = (e: Expense) => e.expense_date.slice(0, 10);

export function findCategoryByName(categories: ExpenseCategory[], name: string) {
  const wanted = name.trim().toLowerCase();
  return categories.find((c) => c.name.trim().toLowerCase() === wanted);
}

export interface CategorySummary {
  key: string;
  name: string;
  count: number;
  total: number;
}

/** Total per kategori, terbesar dulu. */
export function summarizeByCategory(expenses: Expense[]): CategorySummary[] {
  const groups = new Map<string, { name: string; amounts: string[] }>();
  for (const e of expenses) {
    const group = groups.get(categoryKey(e));
    if (group) group.amounts.push(e.amount);
    else groups.set(categoryKey(e), { name: categoryName(e), amounts: [e.amount] });
  }
  return [...groups]
    .map(([key, group]) => ({ key, name: group.name, count: group.amounts.length, total: addMoney(...group.amounts) }))
    .sort((a, b) => b.total - a.total);
}

export type ExpenseSort = "newest" | "oldest" | "largest";

const byNewest = (a: Expense, b: Expense) =>
  b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at);

export function sortExpenses(expenses: Expense[], sort: ExpenseSort): Expense[] {
  return [...expenses].sort((a, b) => {
    if (sort === "largest") return Number(b.amount) - Number(a.amount) || byNewest(a, b);
    return sort === "oldest" ? byNewest(b, a) : byNewest(a, b);
  });
}

/** Kategori yang paling sering dipakai tampil duluan; sisanya urut abjad. */
export function orderByUsage(categories: ExpenseCategory[], history: Expense[]): ExpenseCategory[] {
  const used = new Map<string, number>();
  for (const e of history) used.set(categoryKey(e), (used.get(categoryKey(e)) ?? 0) + 1);
  return [...categories].sort(
    (a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0) || a.name.localeCompare(b.name),
  );
}

/** Keterangan yang pernah dipakai di kategori ini, terbaru dulu, tanpa kembar. */
export function recentEntries(history: Expense[], categoryId: string, limit = 3): Expense[] {
  const seen = new Set<string>();
  const entries: Expense[] = [];
  for (const e of sortExpenses(history, "newest")) {
    const description = e.description?.trim().toLowerCase();
    // Pembayaran komisi dibuat otomatis — bukan untuk disalin jadi catatan manual.
    if (e.is_commission || e.category_id !== categoryId || !description || seen.has(description)) continue;
    seen.add(description);
    entries.push(e);
    if (entries.length === limit) break;
  }
  return entries;
}
