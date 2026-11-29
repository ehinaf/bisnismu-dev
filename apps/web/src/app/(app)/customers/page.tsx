"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, SearchX, Users } from "lucide-react";
import { AvatarBlock } from "@/components/ui/avatar-block";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, DataTableSkeleton, ResultCount, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { MoneyInput } from "@/components/ui/money-input";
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

interface FormState {
  id: string | null;
  name: string;
  phone: string;
  email: string;
  address: string;
  credit_limit: number;
}

const EMPTY_FORM: FormState = { id: null, name: "", phone: "", email: "", address: "", credit_limit: 0 };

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

  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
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

  function openForm(customer?: Customer) {
    setFormError(null);
    setForm(
      customer
        ? {
            id: customer.id,
            name: customer.name ?? "",
            phone: customer.phone ?? "",
            email: customer.email ?? "",
            address: customer.address ?? "",
            credit_limit: Number(customer.credit_limit),
          }
        : EMPTY_FORM,
    );
  }

  async function handleSubmit() {
    if (!form) return;
    setFormError(null);
    if (!form.name.trim() && !form.phone.trim()) return setFormError("Isi minimal nama atau nomor telepon.");
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim() || undefined,
        phone: form.phone.trim() || undefined,
        email: form.email.trim() || undefined,
        address: form.address.trim() || undefined,
        credit_limit: form.credit_limit,
      };
      if (form.id) await apiClient.patch(`/customers/${form.id}`, payload);
      else await apiClient.post("/customers", payload);
      toast.success(form.id ? "Pelanggan diperbarui." : "Pelanggan ditambahkan.");
      setForm(null);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Gagal menyimpan pelanggan.");
    } finally {
      setSaving(false);
    }
  }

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

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.id ? "Ubah Pelanggan" : "Pelanggan Baru"}
        className="sm:max-w-lg"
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
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="name">Nama</Label>
                <Input
                  id="name"
                  autoFocus
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="phone">Telepon / WhatsApp</Label>
                <Input
                  id="phone"
                  type="tel"
                  inputMode="tel"
                  placeholder="0812…"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="email">Email (opsional)</Label>
              <Input
                id="email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="address">Alamat (opsional)</Label>
              <Input
                id="address"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="credit_limit">Limit kasbon (Rp)</Label>
              <MoneyInput
                id="credit_limit"
                placeholder="0"
                value={form.credit_limit}
                onValueChange={(credit_limit) => setForm({ ...form, credit_limit })}
              />
              <p className="text-xs text-muted-foreground">Kosong atau 0 = pelanggan tidak boleh berutang.</p>
            </div>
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
