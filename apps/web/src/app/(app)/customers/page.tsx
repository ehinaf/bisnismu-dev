"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, SearchX, Users } from "lucide-react";
import { CustomerFormModal } from "@/components/customers/customer-form-modal";
import { AvatarBlock } from "@/components/ui/avatar-block";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, DataTableSkeleton, ResultCount, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { apiClient, ApiError } from "@/lib/api-client";
import { dateOf, daysSince, INACTIVE_DAYS, relativeDay } from "@/lib/customers";
import { formatCurrency } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { addMoney, decimal, roundRupiah } from "@/lib/money";
import { receivableReminder } from "@/lib/receivables";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import { toWhatsAppNumber, whatsAppLink } from "@/lib/whatsapp";
import type { Customer, CustomerListRow } from "@/lib/types";

type Filter = "all" | "debt" | "overdue" | "inactive" | "credit";
type Sort = "name" | "debt" | "recent" | "spent" | "visits" | "points";

const customerName = (c: Customer) => c.name ?? c.phone ?? "(tanpa nama)";
const hasDebt = (c: CustomerListRow) => Number(c.receivable_outstanding) > 0;
const isOverdue = (c: CustomerListRow) => Number(c.receivable_overdue) > 0;
const isInactive = (c: CustomerListRow) => !!c.last_visit_at && daysSince(c.last_visit_at) > INACTIVE_DAYS;

function matches(c: CustomerListRow, filter: Filter) {
  if (filter === "debt") return hasDebt(c);
  if (filter === "overdue") return isOverdue(c);
  if (filter === "inactive") return isInactive(c);
  if (filter === "credit") return Number(c.credit_limit) > 0;
  return true;
}

/** Keterangan di bawah sisa kasbon: lewat tempo, jatuh tempo, atau umur kasbon tertua. */
function debtNote(c: CustomerListRow) {
  if (isOverdue(c)) return `Lewat tempo ${formatCurrency(c.receivable_overdue)}`;
  if (c.receivable_next_due_date) return `Jatuh tempo ${dateOf(c.receivable_next_due_date)}`;
  const days = c.receivable_oldest_at ? daysSince(c.receivable_oldest_at) : 0;
  return days > 0 ? `Sejak ${days} hari lalu` : "Sejak hari ini";
}

export default function CustomersPage() {
  const router = useRouter();
  const ready = useManagementGuard();

  const [customers, setCustomers] = useState<CustomerListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editor, setEditor] = useState<{ customer: Customer | null } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<CustomerListRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // Tautan dari Dashboard: ?filter=debt|overdue
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("filter");
    if (wanted === "debt" || wanted === "overdue") setFilter(wanted);
  }, []);
  const [sort, setSort] = useState<Sort>("name");

  const load = useCallback(async () => {
    setError(null);
    try {
      setCustomers(await apiClient.get<CustomerListRow[]>("/customers"));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat pelanggan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  const openForm = (customer?: Customer) => setEditor({ customer: customer ?? null });

  async function handleDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/customers/${pendingDelete.id}`);
      toast.success("Pelanggan dihapus.");
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menghapus pelanggan.");
    } finally {
      setPendingDelete(null);
      setDeleting(false);
    }
  }

  const stats = useMemo(() => {
    const spent = addMoney(...customers.map((c) => c.total_spent));
    const buyers = customers.filter((c) => c.visit_count > 0).length;
    return {
      spent,
      averageSpent: buyers ? roundRupiah(decimal(spent).dividedBy(buyers)) : 0,
      recent: customers.filter((c) => c.last_visit_at && daysSince(c.last_visit_at) <= INACTIVE_DAYS).length,
      debt: addMoney(...customers.map((c) => c.receivable_outstanding)),
      debtors: customers.filter(hasDebt).length,
      overdue: addMoney(...customers.map((c) => c.receivable_overdue)),
      overdueDebtors: customers.filter(isOverdue).length,
    };
  }, [customers]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = customers.filter(
      (c) => matches(c, filter) && (!q || [c.name, c.phone, c.email].some((v) => v?.toLowerCase().includes(q))),
    );
    // Daftar dari server sudah urut nama.
    if (sort === "name") return filtered;
    return [...filtered].sort((a, b) => {
      if (sort === "debt") return decimal(b.receivable_outstanding).comparedTo(a.receivable_outstanding);
      if (sort === "recent") return (b.last_visit_at ?? "").localeCompare(a.last_visit_at ?? "");
      if (sort === "spent") return decimal(b.total_spent).comparedTo(a.total_spent);
      if (sort === "visits") return b.visit_count - a.visit_count;
      return b.loyalty_points - a.loyalty_points;
    });
  }, [customers, query, filter, sort]);

  // Memilih filter utang langsung mengurutkan dari yang terbesar.
  function applyFilter(next: Filter) {
    setFilter(next);
    if (next === "debt" || next === "overdue") setSort("debt");
  }

  const filtered = query.trim() !== "" || filter !== "all";
  function resetFilters() {
    setQuery("");
    setFilter("all");
  }

  const identity = (c: CustomerListRow) => (
    <span className="flex min-w-0 items-center gap-3">
      <AvatarBlock name={customerName(c)} seed={c.id} round />
      <span className="min-w-0">
        <span className="block truncate font-medium">{c.name ?? "(tanpa nama)"}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {[c.phone, c.email].filter(Boolean).join(" · ") || "Belum ada kontak"}
        </span>
      </span>
    </span>
  );

  const none = <span className="text-muted-foreground">—</span>;

  // `short` (daftar HP): tanpa nominal lewat tempo supaya nama tidak terpotong.
  const debt = (c: CustomerListRow, short = false) => (
    <span className="block">
      <span className="block font-semibold">{formatCurrency(c.receivable_outstanding)}</span>
      <span className={cn("block text-xs", isOverdue(c) ? "font-medium text-destructive" : "text-muted-foreground")}>
        {short && isOverdue(c) ? "Lewat tempo" : debtNote(c)}
      </span>
    </span>
  );

  const columns: Array<Column<CustomerListRow>> = [
    { key: "name", header: "Pelanggan", cell: identity },
    {
      key: "last",
      header: "Terakhir datang",
      from: "lg",
      cell: (c) => (c.last_visit_at ? relativeDay(c.last_visit_at) : none),
    },
    { key: "visits", header: "Kunjungan", align: "right", from: "xl", cell: (c) => `${c.visit_count}×` },
    {
      key: "points",
      header: "Poin",
      align: "right",
      from: "2xl",
      cell: (c) => c.loyalty_points.toLocaleString("id-ID"),
    },
    { key: "debt", header: "Sisa kasbon", align: "right", cell: (c) => (hasDebt(c) ? debt(c) : none) },
    { key: "spent", header: "Total belanja", align: "right", cell: (c) => formatCurrency(c.total_spent) },
  ];

  function rowActions(c: CustomerListRow) {
    const wa = toWhatsAppNumber(c.phone);
    const chat = hasDebt(c)
      ? {
          label: "Ingatkan kasbon",
          url: whatsAppLink(receivableReminder(c.name, c.receivable_outstanding), c.phone),
        }
      : { label: "Chat WhatsApp", url: `https://wa.me/${wa}` };
    return [
      { label: "Detail & riwayat", onSelect: () => router.push(`/customers/${c.id}`) },
      ...(wa ? [{ label: chat.label, onSelect: () => window.open(chat.url, "_blank", "noopener") }] : []),
      { label: "Ubah", onSelect: () => openForm(c) },
      { label: "Hapus", onSelect: () => setPendingDelete(c), destructive: true },
    ];
  }

  if (!ready) return null;

  return (
    <Page width="full">
      <PageHeader
        title="Pelanggan"
        description="Data pelanggan, poin loyalti, dan kasbon"
        action={
          <Button onClick={() => openForm()}>
            <Plus className="h-4 w-4" /> Pelanggan Baru
          </Button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <>
          <SkeletonStatCards count={4} className="lg:grid-cols-4" />
          <DataTableSkeleton label="Memuat pelanggan" />
        </>
      ) : customers.length === 0 ? (
        !error && (
          <EmptyState
            icon={Users}
            title="Belum ada pelanggan"
            description="Simpan pelanggan langganan untuk kasbon dan riwayat belanja."
            action={
              <Button size="sm" onClick={() => openForm()}>
                <Plus className="h-4 w-4" /> Pelanggan Baru
              </Button>
            }
          />
        )
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label="Pelanggan"
              value={customers.length.toLocaleString("id-ID")}
              hint={`${stats.recent} datang dalam ${INACTIVE_DAYS} hari terakhir`}
            />
            <StatCard
              label="Kasbon belum lunas"
              value={formatCurrency(stats.debt)}
              hint={stats.debtors ? `${stats.debtors} pelanggan masih berutang` : "Tidak ada yang berutang"}
              onClick={() => applyFilter(filter === "debt" ? "all" : "debt")}
              active={filter === "debt"}
            />
            <StatCard
              label="Lewat jatuh tempo"
              value={formatCurrency(stats.overdue)}
              hint={stats.overdueDebtors ? `${stats.overdueDebtors} pelanggan perlu diingatkan` : "Tidak ada"}
              accent={stats.overdueDebtors ? "negative" : undefined}
              onClick={() => applyFilter(filter === "overdue" ? "all" : "overdue")}
              active={filter === "overdue"}
            />
            <StatCard
              label="Total belanja"
              value={formatCurrency(stats.spent)}
              hint={
                stats.averageSpent
                  ? `Rata-rata ${formatCurrency(stats.averageSpent)} per pelanggan`
                  : "Belum ada belanja"
              }
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <SearchInput
              value={query}
              onChange={setQuery}
              label="Cari pelanggan"
              placeholder="Cari nama, telepon, atau email…"
              className="w-full sm:w-auto sm:min-w-[16rem] sm:flex-1 xl:max-w-[26rem]"
            />
            <Select
              aria-label="Urutkan"
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="h-10 rounded-xl sm:ml-auto sm:w-52"
            >
              <option value="name">Nama A–Z</option>
              <option value="debt">Kasbon terbesar</option>
              <option value="recent">Terakhir datang</option>
              <option value="spent">Belanja terbanyak</option>
              <option value="visits">Paling sering datang</option>
              <option value="points">Poin terbanyak</option>
            </Select>
            <FilterChips
              className="w-full"
              label="Filter pelanggan"
              value={filter}
              onChange={applyFilter}
              options={(
                [
                  ["all", "Semua"],
                  ["debt", "Punya kasbon"],
                  ["overdue", "Lewat tempo"],
                  ["inactive", "Lama tidak datang"],
                  ["credit", "Boleh kasbon"],
                ] as const
              ).map(([value, label]) => ({
                value,
                label,
                count: customers.filter((c) => matches(c, value)).length,
              }))}
            />
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Tidak ada pelanggan yang cocok"
              description="Ubah kata kunci atau filter."
              action={
                <Button size="sm" variant="outline" onClick={resetFilters}>
                  Reset filter
                </Button>
              }
            />
          ) : (
            <DataTable
              label="Daftar pelanggan"
              columns={columns}
              rows={visible}
              rowKey={(c) => c.id}
              rowLabel={customerName}
              onRowClick={(c) => router.push(`/customers/${c.id}`)}
              actions={rowActions}
              mobile={(c) => (
                <span className="flex items-center justify-between gap-3">
                  {identity(c)}
                  <span className="shrink-0 text-right text-sm tabular-nums">
                    {hasDebt(c) ? (
                      debt(c, true)
                    ) : (
                      <span className="font-semibold">{formatCurrency(c.total_spent)}</span>
                    )}
                  </span>
                </span>
              )}
              footer={
                <ResultCount
                  shown={visible.length}
                  total={customers.length}
                  noun="pelanggan"
                  onReset={filtered ? resetFilters : undefined}
                />
              }
            />
          )}
        </>
      )}

      {editor && (
        <CustomerFormModal customer={editor.customer} onSaved={() => void load()} onClose={() => setEditor(null)} />
      )}

      <ConfirmDialog
        open={!!pendingDelete && !hasDebt(pendingDelete)}
        title="Hapus pelanggan?"
        description={`"${pendingDelete ? customerName(pendingDelete) : ""}" akan dihapus dari daftar pelanggan.`}
        confirmLabel="Hapus"
        destructive
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setPendingDelete(null)}
      />
      <ConfirmDialog
        open={!!pendingDelete && hasDebt(pendingDelete)}
        title="Kasbon belum lunas"
        description={
          pendingDelete
            ? `${customerName(pendingDelete)} masih punya kasbon ${formatCurrency(pendingDelete.receivable_outstanding)}. Lunasi dulu sebelum menghapus pelanggan ini.`
            : ""
        }
        confirmLabel="Lihat kasbon"
        onConfirm={() => pendingDelete && router.push(`/customers/${pendingDelete.id}`)}
        onClose={() => setPendingDelete(null)}
      />
    </Page>
  );
}
