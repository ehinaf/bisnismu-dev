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
import { formatCurrency } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { addMoney, decimal, roundRupiah } from "@/lib/money";
import { toast } from "@/lib/stores/toast-store";
import { toWhatsAppNumber } from "@/lib/whatsapp";
import type { Customer } from "@/lib/types";

type Filter = "all" | "returning" | "credit" | "new";
type Sort = "name" | "spent" | "visits" | "points";

const customerName = (c: Customer) => c.name ?? c.phone ?? "(tanpa nama)";

function matches(c: Customer, filter: Filter) {
  if (filter === "returning") return c.visit_count >= 2;
  if (filter === "credit") return Number(c.credit_limit) > 0;
  if (filter === "new") return c.visit_count === 0;
  return true;
}

export default function CustomersPage() {
  const router = useRouter();
  const ready = useManagementGuard();

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editor, setEditor] = useState<{ customer: Customer | null } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("name");

  const load = useCallback(async () => {
    setError(null);
    try {
      setCustomers(await apiClient.get<Customer[]>("/customers"));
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
      buyers,
      averageSpent: buyers ? roundRupiah(decimal(spent).dividedBy(buyers)) : 0,
      returning: customers.filter((c) => matches(c, "returning")).length,
      points: customers.reduce((sum, c) => sum + c.loyalty_points, 0),
      withCredit: customers.filter((c) => matches(c, "credit")).length,
      creditTotal: addMoney(...customers.map((c) => c.credit_limit)),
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
      if (sort === "spent") return decimal(b.total_spent).comparedTo(a.total_spent);
      if (sort === "visits") return b.visit_count - a.visit_count;
      return b.loyalty_points - a.loyalty_points;
    });
  }, [customers, query, filter, sort]);

  const filtered = query.trim() !== "" || filter !== "all";
  function resetFilters() {
    setQuery("");
    setFilter("all");
  }

  const identity = (c: Customer) => (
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

  const columns: Array<Column<Customer>> = [
    { key: "name", header: "Pelanggan", cell: identity },
    { key: "visits", header: "Kunjungan", align: "right", from: "lg", cell: (c) => `${c.visit_count}×` },
    {
      key: "points",
      header: "Poin",
      align: "right",
      from: "lg",
      cell: (c) => c.loyalty_points.toLocaleString("id-ID"),
    },
    {
      key: "credit",
      header: "Limit kasbon",
      align: "right",
      from: "xl",
      cell: (c) =>
        Number(c.credit_limit) > 0 ? formatCurrency(c.credit_limit) : <span className="text-muted-foreground">—</span>,
    },
    {
      key: "spent",
      header: "Total belanja",
      align: "right",
      cell: (c) => <span className="font-semibold">{formatCurrency(c.total_spent)}</span>,
    },
  ];

  function rowActions(c: Customer) {
    const wa = toWhatsAppNumber(c.phone);
    return [
      { label: "Detail & kasbon", onSelect: () => router.push(`/customers/${c.id}`) },
      ...(wa
        ? [{ label: "Chat WhatsApp", onSelect: () => window.open(`https://wa.me/${wa}`, "_blank", "noopener") }]
        : []),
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
              hint={`${stats.returning} sudah belanja lebih dari sekali`}
            />
            <StatCard
              label="Total belanja"
              value={formatCurrency(stats.spent)}
              hint={
                stats.buyers ? `Rata-rata ${formatCurrency(stats.averageSpent)} per pelanggan` : "Belum ada belanja"
              }
            />
            <StatCard label="Poin beredar" value={stats.points.toLocaleString("id-ID")} hint="Belum ditukar" />
            <StatCard
              label="Boleh kasbon"
              value={String(stats.withCredit)}
              hint={stats.withCredit ? `Total limit ${formatCurrency(stats.creditTotal)}` : "Belum ada limit diberikan"}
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
              <option value="spent">Belanja terbanyak</option>
              <option value="visits">Paling sering datang</option>
              <option value="points">Poin terbanyak</option>
            </Select>
            <FilterChips
              className="w-full"
              label="Filter pelanggan"
              value={filter}
              onChange={setFilter}
              options={(
                [
                  ["all", "Semua"],
                  ["returning", "Langganan"],
                  ["credit", "Boleh kasbon"],
                  ["new", "Belum belanja"],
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
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{formatCurrency(c.total_spent)}</span>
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
        open={!!pendingDelete}
        title="Hapus pelanggan?"
        description={`"${pendingDelete ? customerName(pendingDelete) : ""}" akan dihapus dari daftar pelanggan.`}
        confirmLabel="Hapus"
        destructive
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => setPendingDelete(null)}
      />
    </Page>
  );
}
