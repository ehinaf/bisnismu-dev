"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, ReceiptText, UserPlus, UserRound, X } from "lucide-react";
import { CustomerPickerModal } from "@/components/pos/customer-picker-modal";
import { Button } from "@/components/ui/button";
import { FilterChips } from "@/components/ui/filter-chips";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LeaveGuard } from "@/components/ui/leave-guard";
import { SearchInput } from "@/components/ui/search-input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import { localIsoDate, todayIso } from "@/lib/dates";
import { formatCurrency } from "@/lib/format";
import { invoiceDate } from "@/lib/invoices";
import { addMoney } from "@/lib/money";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { Customer, EligibleInvoiceTransaction, InvoiceDetail } from "@/lib/types";

interface SelectedSection {
  transaction: EligibleInvoiceTransaction;
  label: string;
}

type PickedCustomer = { id: string; name: string; address: string | null };

const TEXTAREA =
  "w-full resize-none rounded-lg border border-input bg-card px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring";

const DUE_PRESETS = [
  { days: 0, label: "Tanpa" },
  { days: 7, label: "7 hari" },
  { days: 14, label: "14 hari" },
  { days: 30, label: "30 hari" },
];

function addDays(iso: string, days: number) {
  const [y, m, d] = iso.split("-").map(Number);
  return localIsoDate(new Date(y, m - 1, d + days));
}

const txDate = (t: EligibleInvoiceTransaction) => invoiceDate(t.completed_at ?? t.created_at, "short");

/**
 * Buat / ubah faktur: pilih satu atau beberapa transaksi selesai (tiap transaksi =
 * satu bagian bersubtotal dengan judul opsional), lalu isi "Faktur kepada".
 */
export function InvoiceForm({
  invoice,
  initialIds = [],
  initialCustomerId,
}: {
  invoice?: InvoiceDetail;
  initialIds?: string[];
  /** Dari halaman pelanggan: pelanggan & alamatnya langsung terisi. */
  initialCustomerId?: string | null;
}) {
  const router = useRouter();
  const editing = !!invoice;

  const [sections, setSections] = useState<SelectedSection[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(editing || initialIds.length > 0);
  const [customer, setCustomer] = useState<PickedCustomer | null>(
    invoice?.customer ? { id: invoice.customer.id, name: invoice.customer.name ?? "Tanpa nama", address: invoice.customer.address } : null,
  );
  const [billToName, setBillToName] = useState(invoice?.bill_to_name ?? "");
  const [billToAddress, setBillToAddress] = useState(invoice?.bill_to_address ?? "");
  const [issueDate, setIssueDate] = useState(invoice?.issue_date ?? todayIso());
  const [dueDate, setDueDate] = useState(invoice?.due_date ?? "");
  const [notes, setNotes] = useState(invoice?.notes ?? "");
  const [dirty, setDirty] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Daftar transaksi yang bisa ditambahkan.
  const [scope, setScope] = useState<"customer" | "all">("customer");
  const [search, setSearch] = useState("");
  const [candidates, setCandidates] = useState<EligibleInvoiceTransaction[] | null>(null);
  const [candidateError, setCandidateError] = useState<string | null>(null);

  const touch = () => setDirty(true);

  // Pelanggan dari transaksi terpilih mengunci pelanggan faktur.
  const lockedCustomer = useMemo(() => sections.find((s) => s.transaction.customer)?.transaction.customer ?? null, [sections]);

  function applyCustomer(next: PickedCustomer | null, { fillEmpty = true } = {}) {
    setCustomer(next);
    if (!next || !fillEmpty) return;
    setBillToName((name) => name.trim() || next.name);
    setBillToAddress((address) => address.trim() || next.address || "");
  }

  // Isi awal: bagian faktur yang diubah, atau transaksi dari tautan "Faktur" di struk.
  const initialKey = invoice ? invoice.sections.map((s) => s.transaction.id).join(",") : initialIds.join(",");
  useEffect(() => {
    if (!initialKey) return;
    const params = new URLSearchParams({ ids: initialKey });
    if (invoice) params.set("invoice_id", invoice.id);
    apiClient
      .get<EligibleInvoiceTransaction[]>(`/invoices/eligible-transactions?${params}`)
      .then((rows) => {
        const byId = new Map(rows.map((r) => [r.id, r]));
        const order = initialKey.split(",");
        const labels = new Map(invoice?.sections.map((s) => [s.transaction.id, s.label ?? ""]));
        const picked = order.flatMap((id) => (byId.has(id) ? [{ transaction: byId.get(id)!, label: labels.get(id) ?? "" }] : []));
        setSections(picked);
        if (!invoice) {
          if (picked.length < order.length) setError("Sebagian transaksi tidak bisa difakturkan (belum selesai, dibatalkan, atau sudah ada di faktur lain).");
          const fromTx = picked.find((p) => p.transaction.customer)?.transaction.customer;
          if (fromTx) applyCustomer({ id: fromTx.id, name: fromTx.name ?? "Tanpa nama", address: fromTx.address });
        }
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Gagal memuat transaksi."))
      .finally(() => setLoadingInitial(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat halaman dibuka
  }, [initialKey]);

  useEffect(() => {
    if (!initialCustomerId || invoice || initialIds.length > 0) return;
    apiClient
      .get<Customer>(`/customers/${initialCustomerId}`)
      .then((c) => applyCustomer({ id: c.id, name: c.name ?? "Tanpa nama", address: c.address }))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat halaman dibuka
  }, [initialCustomerId]);

  const filterCustomerId = scope === "customer" ? (lockedCustomer?.id ?? customer?.id) : undefined;
  useEffect(() => {
    const params = new URLSearchParams();
    if (filterCustomerId) params.set("customer_id", filterCustomerId);
    if (search.trim()) params.set("search", search.trim());
    if (invoice) params.set("invoice_id", invoice.id);
    let cancelled = false;
    const timer = setTimeout(() => {
      apiClient
        .get<EligibleInvoiceTransaction[]>(`/invoices/eligible-transactions?${params}`)
        .then((rows) => {
          if (cancelled) return;
          setCandidates(rows);
          setCandidateError(null);
        })
        .catch((err) => !cancelled && setCandidateError(err instanceof ApiError ? err.message : "Gagal memuat transaksi."));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [filterCustomerId, search, invoice]);

  const selectedIds = new Set(sections.map((s) => s.transaction.id));
  const available = (candidates ?? []).filter((t) => {
    if (selectedIds.has(t.id)) return false;
    // Transaksi pelanggan lain tidak bisa digabung dengan pelanggan yang sudah terkunci.
    return !lockedCustomer || !t.customer || t.customer.id === lockedCustomer.id;
  });

  function addSection(t: EligibleInvoiceTransaction) {
    touch();
    setSections((list) => [...list, { transaction: t, label: "" }]);
    if (t.customer && !lockedCustomer) applyCustomer({ id: t.customer.id, name: t.customer.name ?? "Tanpa nama", address: t.customer.address });
  }

  function move(index: number, delta: number) {
    touch();
    setSections((list) => {
      const next = [...list];
      const [row] = next.splice(index, 1);
      next.splice(index + delta, 0, row);
      return next;
    });
  }

  const total = addMoney(...sections.map((s) => s.transaction.total));
  const due = addMoney(...sections.map((s) => s.transaction.amount_due));

  const problems = {
    sections: sections.length === 0 ? "Pilih minimal satu transaksi." : null,
    name: !billToName.trim() ? "Isi nama penerima faktur." : null,
    due: dueDate && dueDate < issueDate ? "Jatuh tempo tidak boleh sebelum tanggal faktur." : null,
  };
  const fieldError = (key: keyof typeof problems) =>
    showErrors && problems[key] ? <p className="text-xs text-destructive">{problems[key]}</p> : null;

  async function save() {
    setShowErrors(true);
    setError(null);
    if (Object.values(problems).some(Boolean)) return;
    setSaving(true);
    const body = {
      customer_id: lockedCustomer ? lockedCustomer.id : (customer?.id ?? null),
      bill_to_name: billToName.trim(),
      bill_to_address: billToAddress.trim() || null,
      issue_date: issueDate,
      due_date: dueDate || null,
      notes: notes.trim() || null,
      transactions: sections.map((s) => ({ transaction_id: s.transaction.id, label: s.label.trim() || null })),
    };
    try {
      const saved = editing
        ? await apiClient.patch<InvoiceDetail>(`/invoices/${invoice.id}`, body)
        : await apiClient.post<InvoiceDetail>("/invoices", body);
      setDirty(false);
      toast.success(editing ? "Faktur diperbarui." : `Faktur ${saved.invoice_number} dibuat.`);
      router.push(`/invoices/${saved.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan faktur.");
      setSaving(false);
    }
  }

  const effectiveCustomer = lockedCustomer
    ? { id: lockedCustomer.id, name: lockedCustomer.name ?? "Tanpa nama" }
    : customer
      ? { id: customer.id, name: customer.name }
      : null;

  return (
    <>
      <LeaveGuard when={dirty && !saving} title="Tinggalkan faktur?" description="Perubahan pada faktur ini belum disimpan." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
        {/* Kiri: bagian faktur + transaksi yang bisa ditambahkan */}
        <div className="flex min-w-0 flex-col gap-4">
          <section aria-labelledby="sections-title" className="rounded-2xl border border-border bg-card">
            <header className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3">
              <h2 id="sections-title" className="text-sm font-semibold">
                Isi faktur
              </h2>
              <p className="text-xs text-muted-foreground">Satu transaksi = satu bagian dengan subtotal sendiri</p>
            </header>
            {loadingInitial ? (
              <div className="flex flex-col gap-3 p-4">
                <Skeleton className="h-20 rounded-xl" />
              </div>
            ) : sections.length === 0 ? (
              <div className={cn("flex flex-col items-center gap-1 px-4 py-10 text-center text-sm", showErrors && "text-destructive")}>
                <ReceiptText aria-hidden className="mb-1 h-6 w-6 text-muted-foreground" />
                <p className="font-medium">Belum ada transaksi</p>
                <p className="text-muted-foreground">Tambahkan dari daftar di bawah. Pilih beberapa untuk satu faktur gabungan.</p>
              </div>
            ) : (
              <ol className="divide-y divide-border">
                {sections.map((section, index) => {
                  const t = section.transaction;
                  return (
                    <li key={t.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {index + 1}
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-2">
                        <Input
                          aria-label={`Judul bagian ${index + 1}`}
                          value={section.label}
                          maxLength={150}
                          placeholder={sections.length > 1 ? "Judul bagian, mis. Perbaikan PC Ruang Sidang 1" : "Judul (opsional)"}
                          onChange={(e) => {
                            touch();
                            const label = e.target.value;
                            setSections((list) => list.map((s) => (s.transaction.id === t.id ? { ...s, label } : s)));
                          }}
                        />
                        <p className="text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">{t.transaction_number}</span> · {txDate(t)}
                          {t.customer?.name ? ` · ${t.customer.name}` : ""}
                        </p>
                        <p className="truncate text-sm text-muted-foreground">
                          {t.item_names.join(", ")}
                          {t.item_count > t.item_names.length ? ` +${t.item_count - t.item_names.length} lainnya` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-start justify-between gap-3 sm:flex-col sm:items-end">
                        <span className="text-right">
                          <span className="block font-semibold tabular-nums">{formatCurrency(t.total)}</span>
                          <span className={cn("block text-xs", Number(t.amount_due) > 0 ? "text-warning" : "text-success")}>
                            {Number(t.amount_due) > 0 ? `Kasbon ${formatCurrency(t.amount_due)}` : "Lunas"}
                          </span>
                        </span>
                        <span className="flex gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Naikkan"
                            disabled={index === 0}
                            onClick={() => move(index, -1)}
                          >
                            <ArrowUp className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Turunkan"
                            disabled={index === sections.length - 1}
                            onClick={() => move(index, 1)}
                          >
                            <ArrowDown className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Keluarkan ${t.transaction_number}`}
                            onClick={() => {
                              touch();
                              setSections((list) => list.filter((s) => s.transaction.id !== t.id));
                            }}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {fieldError("sections") && <div className="px-4 pb-3">{fieldError("sections")}</div>}
          </section>

          <section aria-labelledby="candidates-title" className="rounded-2xl border border-border bg-card">
            <header className="flex flex-col gap-3 border-b border-border px-4 py-3">
              <h2 id="candidates-title" className="text-sm font-semibold">
                Tambah transaksi
              </h2>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <SearchInput
                  value={search}
                  onChange={setSearch}
                  label="Cari transaksi"
                  placeholder="Cari nomor, catatan, atau nama item"
                  className="sm:flex-1"
                  shortcut={false}
                />
                {effectiveCustomer && (
                  <FilterChips
                    label="Cakupan transaksi"
                    value={scope}
                    onChange={setScope}
                    options={[
                      { value: "customer", label: effectiveCustomer.name },
                      { value: "all", label: "Semua" },
                    ]}
                  />
                )}
              </div>
            </header>
            {candidateError ? (
              <p className="px-4 py-6 text-sm text-destructive">{candidateError}</p>
            ) : candidates === null ? (
              <div className="flex flex-col gap-2 p-4">
                <Skeleton className="h-12 rounded-xl" />
                <Skeleton className="h-12 rounded-xl" />
              </div>
            ) : available.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                {search.trim()
                  ? "Tidak ada transaksi yang cocok."
                  : "Tidak ada transaksi selesai yang belum difakturkan."}
              </p>
            ) : (
              <ul className="max-h-[28rem] divide-y divide-border overflow-y-auto">
                {available.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => addSection(t)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          {t.transaction_number}
                          <span className="font-normal text-muted-foreground"> · {txDate(t)}</span>
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[t.customer?.name ?? "Tanpa pelanggan", t.notes, t.item_names.join(", ")].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-semibold tabular-nums">{formatCurrency(t.total)}</span>
                        {Number(t.amount_due) > 0 && (
                          <span className="block text-xs text-warning">Kasbon {formatCurrency(t.amount_due)}</span>
                        )}
                      </span>
                      <Plus aria-hidden className="h-4 w-4 shrink-0 text-primary" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Kanan: penerima, tanggal, ringkasan */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-4">
          <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-col gap-1.5">
              <Label>Pelanggan</Label>
              <button
                type="button"
                disabled={!!lockedCustomer}
                onClick={() => setPickerOpen(true)}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  effectiveCustomer ? "border-border" : "border-dashed border-border text-muted-foreground",
                  lockedCustomer ? "cursor-default bg-muted/40" : "hover:border-primary/40",
                )}
              >
                {effectiveCustomer ? <UserRound aria-hidden className="h-4 w-4 text-primary" /> : <UserPlus aria-hidden className="h-4 w-4" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-foreground">
                    {effectiveCustomer ? effectiveCustomer.name : "Pilih pelanggan (opsional)"}
                  </span>
                  {lockedCustomer && <span className="block text-xs text-muted-foreground">Mengikuti pelanggan di transaksi</span>}
                </span>
                {!lockedCustomer && <span className="text-xs font-semibold text-primary">{effectiveCustomer ? "Ganti" : "Pilih"}</span>}
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="bill-to-name">Faktur kepada</Label>
              <Input
                id="bill-to-name"
                value={billToName}
                maxLength={150}
                placeholder="Nama instansi / pelanggan"
                className={cn(showErrors && problems.name && "border-destructive")}
                onChange={(e) => {
                  touch();
                  setBillToName(e.target.value);
                }}
              />
              {fieldError("name")}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="bill-to-address">Alamat</Label>
              <textarea
                id="bill-to-address"
                rows={2}
                maxLength={500}
                value={billToAddress}
                placeholder="Alamat penerima (opsional)"
                className={TEXTAREA}
                onChange={(e) => {
                  touch();
                  setBillToAddress(e.target.value);
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="issue-date">Tanggal faktur</Label>
                <Input
                  id="issue-date"
                  type="date"
                  value={issueDate}
                  onChange={(e) => {
                    touch();
                    if (e.target.value) setIssueDate(e.target.value);
                  }}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="due-date">Jatuh tempo</Label>
                <Input
                  id="due-date"
                  type="date"
                  value={dueDate}
                  min={issueDate}
                  className={cn(showErrors && problems.due && "border-destructive")}
                  onChange={(e) => {
                    touch();
                    setDueDate(e.target.value);
                  }}
                />
              </div>
            </div>
            <div className="-mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Jatuh tempo cepat">
              {DUE_PRESETS.map((preset) => {
                const value = preset.days ? addDays(issueDate, preset.days) : "";
                return (
                  <button
                    key={preset.days}
                    type="button"
                    aria-pressed={dueDate === value}
                    onClick={() => {
                      touch();
                      setDueDate(value);
                    }}
                    className={cn(
                      "h-7 rounded-full border px-2.5 text-xs font-medium transition-colors",
                      dueDate === value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            {fieldError("due")}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="invoice-notes">Catatan</Label>
              <textarea
                id="invoice-notes"
                rows={3}
                maxLength={2000}
                value={notes}
                placeholder="Mis. nomor rekening, nomor SPK/PO, atau syarat pembayaran"
                className={TEXTAREA}
                onChange={(e) => {
                  touch();
                  setNotes(e.target.value);
                }}
              />
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
            <dl className="flex flex-col gap-1 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Transaksi</dt>
                <dd>{sections.length}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Total faktur</dt>
                <dd className="text-lg font-semibold tabular-nums">{formatCurrency(total)}</dd>
              </div>
              {sections.length > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Belum dibayar</dt>
                  <dd className={cn("tabular-nums", due > 0 ? "text-warning" : "text-success")}>
                    {due > 0 ? formatCurrency(due) : "Lunas"}
                  </dd>
                </div>
              )}
            </dl>
            {error && (
              <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
            <Button className="h-11" disabled={saving || loadingInitial} onClick={() => void save()}>
              {saving ? "Menyimpan..." : editing ? "Simpan perubahan" : "Simpan faktur"}
            </Button>
          </section>
        </aside>
      </div>

      <CustomerPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        selection={{
          selected: customer ? { id: customer.id, name: customer.name } : null,
          onSelect: (next: Customer | null) => {
            touch();
            applyCustomer(next ? { id: next.id, name: next.name ?? "Tanpa nama", address: next.address } : null);
          },
          createHint: "Langsung dipilih sebagai penerima faktur.",
          clearLabel: "Lepas pelanggan",
        }}
      />
    </>
  );
}
