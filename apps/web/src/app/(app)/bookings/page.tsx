"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Plus, SearchX } from "lucide-react";
import { BookingCard } from "@/components/bookings/booking-card";
import { BookingFormModal } from "@/components/bookings/booking-form-modal";
import { CommissionPanel } from "@/components/bookings/commission-panel";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Input } from "@/components/ui/input";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { ScrollFade } from "@/components/ui/scroll-fade";
import { SearchInput } from "@/components/ui/search-input";
import { Skeleton, SkeletonRegion, SkeletonStatCards } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { Tabs } from "@/components/ui/tabs";
import { apiClient, ApiError } from "@/lib/api-client";
import { BOOKING_STATUS, bookingServices, isPayable } from "@/lib/bookings";
import { isCommissionable } from "@/lib/cart-lines";
import { localIsoDate, todayIso } from "@/lib/dates";
import { formatCurrency } from "@/lib/format";
import { useManagementGuard } from "@/lib/hooks/use-management-guard";
import { addMoney } from "@/lib/money";
import { useCartStore } from "@/lib/stores/cart-store";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type {
  Booking,
  BookingStatus,
  CatalogItem,
  CommissionEntry,
  CommissionPayment,
  CommissionSummaryRow,
  Customer,
  StaffOption,
} from "@/lib/types";

type Filter = "open" | "all" | "pending" | "confirmed" | "in_progress" | "completed" | "closed";
type Period = { from: string; to: string };

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3";

const shifted = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return localIsoDate(d);
};

const PERIODS: Array<{ label: string; range: () => Period }> = [
  { label: "Semua", range: () => ({ from: "", to: "" }) },
  { label: "Hari ini", range: () => ({ from: todayIso(), to: todayIso() }) },
  { label: "Besok", range: () => ({ from: shifted(1), to: shifted(1) }) },
  { label: "7 hari ke depan", range: () => ({ from: todayIso(), to: shifted(6) }) },
];

function matches(b: Booking, filter: Filter) {
  if (filter === "all") return true;
  // Belum rampung: masih berjalan, atau selesai tetapi belum dibayar.
  if (filter === "open") return isPayable(b) || b.status === "pending" || b.status === "in_progress";
  if (filter === "closed") return b.status === "cancelled" || b.status === "no_show";
  return b.status === filter;
}

function dayTitle(day: string) {
  const label = new Date(`${day}T00:00:00`).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  if (day === todayIso()) return `Hari ini · ${label}`;
  if (day === shifted(1)) return `Besok · ${label}`;
  return label;
}

export default function BookingsPage() {
  const router = useRouter();
  const ready = useManagementGuard();
  const outlet = useActiveOutlet();
  const settings = useBusinessSettings();
  const bookingsEnabled = !!settings?.enable_bookings;
  const commissionEnabled = !!settings?.enable_commission;
  const [selectedTab, setTab] = useState("bookings");
  // Tab fitur yang mati tidak ditampilkan; bila booking mati, mulai dari komisi.
  const tab = bookingsEnabled && (selectedTab === "bookings" || !commissionEnabled) ? "bookings" : "commission";
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [commissionRows, setCommissionRows] = useState<CommissionEntry[]>([]);
  const [summaries, setSummaries] = useState<CommissionSummaryRow[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [services, setServices] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [period, setPeriod] = useState<Period>({ from: "", to: "" });
  const [filter, setFilter] = useState<Filter>("open");
  const [query, setQuery] = useState("");
  const [pendingPayment, setPendingPayment] = useState<CommissionSummaryRow | null>(null);
  const [pendingCancel, setPendingCancel] = useState<Booking | null>(null);

  const loadBookings = useCallback(async () => {
    if (!outlet || !bookingsEnabled) return;
    const params = new URLSearchParams({ outlet_id: outlet.id });
    if (period.from) params.set("from", new Date(`${period.from}T00:00:00`).toISOString());
    if (period.to) params.set("to", new Date(`${period.to}T23:59:59.999`).toISOString());
    setBookings(await apiClient.get<Booking[]>(`/bookings?${params.toString()}`));
  }, [outlet, bookingsEnabled, period]);

  const loadCommission = useCallback(async () => {
    if (!commissionEnabled) return;
    const [entries, summary] = await Promise.all([
      apiClient.get<CommissionEntry[]>("/commissions?status=unpaid"),
      apiClient.get<CommissionSummaryRow[]>("/commissions/summary"),
    ]);
    setCommissionRows(entries);
    setSummaries(summary);
  }, [commissionEnabled]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [customerList, staffList, itemList] = await Promise.all([
        apiClient.get<Customer[]>("/customers"),
        apiClient.get<StaffOption[]>("/tenant/staff"),
        apiClient.get<CatalogItem[]>("/catalog/items"),
      ]);
      setCustomers(customerList);
      setStaff(staffList);
      setServices(itemList.filter((item) => item.item_type === "service"));
      await Promise.all([loadBookings(), loadCommission()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat booking dan komisi.");
    } finally {
      setLoading(false);
    }
  }, [loadBookings, loadCommission]);

  useEffect(() => {
    if (ready && settings) void load();
  }, [ready, settings, load]);

  async function updateBooking(booking: Booking, status: BookingStatus) {
    setBusy(true);
    try {
      await apiClient.patch(`/bookings/${booking.id}`, { status });
      toast.success(`Status booking: ${BOOKING_STATUS[status].label.toLowerCase()}.`);
      await loadBookings();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal memperbarui booking.");
    } finally {
      setBusy(false);
      setPendingCancel(null);
    }
  }

  // Isi keranjang kasir dengan layanan booking, lalu bayar seperti penjualan biasa.
  async function payBooking(booking: Booking) {
    const cart = useCartStore.getState();
    if (cart.items.length > 0 && cart.booking?.id !== booking.id) {
      toast.error("Selesaikan atau kosongkan keranjang kasir terlebih dahulu.");
      return;
    }
    setBusy(true);
    try {
      const customer = booking.customer_id ? await apiClient.get<Customer>(`/customers/${booking.customer_id}`) : null;
      const staffIds = new Set(staff.map((person) => person.id));
      cart.startBooking(
        { id: booking.id, number: booking.booking_number, outlet_id: booking.outlet_id },
        booking.items.map((line) => {
          const commissionable = isCommissionable(line.item);
          return {
            item_id: line.item_id,
            name: line.item.name,
            variant_id: line.variant_id,
            variant_name: line.variant?.name,
            unit_price: addMoney(line.item.base_price, line.variant?.price_adjustment ?? 0),
            quantity: Number(line.quantity),
            commissionable,
            served_by:
              commissionable && booking.assigned_to && staffIds.has(booking.assigned_to) ? booking.assigned_to : null,
          };
        }),
        customer
          ? { id: customer.id, name: customer.name ?? "Tanpa nama", loyalty_points: customer.loyalty_points }
          : null,
      );
      router.push("/transactions");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menyiapkan pembayaran booking.");
    } finally {
      setBusy(false);
    }
  }

  async function payCommission() {
    if (!pendingPayment) return;
    setBusy(true);
    try {
      const result = await apiClient.post<CommissionPayment>("/commissions/pay", {
        user_id: pendingPayment.user_id,
        amount: Number(pendingPayment.payable),
      });
      toast.success(`Komisi ${pendingPayment.name} ${formatCurrency(result.amount)} dicatat sebagai dibayar.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal mencatat pembayaran komisi.");
    } finally {
      setPendingPayment(null);
      setBusy(false);
      await loadCommission().catch(() => undefined);
    }
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bookings
      .filter(
        (b) =>
          matches(b, filter) &&
          (!q ||
            [b.booking_number, b.customer?.name, b.customer?.phone, b.assignee?.name, bookingServices(b)].some((v) =>
              v?.toLowerCase().includes(q),
            )),
      )
      .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
  }, [bookings, filter, query]);

  // Hari ini & mendatang di atas (terdekat dulu), yang sudah lewat di bawah (terbaru dulu).
  const days = useMemo(() => {
    const groups = new Map<string, Booking[]>();
    for (const b of visible) {
      const day = localIsoDate(new Date(b.scheduled_at));
      const group = groups.get(day);
      if (group) group.push(b);
      else groups.set(day, [b]);
    }
    const today = todayIso();
    const entries = [...groups];
    return [...entries.filter(([d]) => d >= today), ...entries.filter(([d]) => d < today).reverse()];
  }, [visible]);

  const counts = {
    today: bookings.filter((b) => localIsoDate(new Date(b.scheduled_at)) === todayIso() && !matches(b, "closed"))
      .length,
    pending: bookings.filter((b) => b.status === "pending").length,
    inProgress: bookings.filter((b) => b.status === "in_progress").length,
    payable: bookings.filter(isPayable).length,
  };

  if (!ready) return null;

  if (settings && !bookingsEnabled && !commissionEnabled) {
    return (
      <Page width="full">
        <PageHeader title="Booking & Komisi" />
        <EmptyState
          icon={CalendarClock}
          title="Fitur belum aktif"
          description="Aktifkan Booking layanan atau Komisi staf di Pengaturan → Fitur."
        />
      </Page>
    );
  }

  const nothingOpen = filter === "open" && !query.trim();
  const newBooking = (size?: "sm") => (
    <Button size={size} disabled={!outlet} onClick={() => setCreating(true)}>
      <Plus className="h-4 w-4" /> Booking Baru
    </Button>
  );
  const tabs = [
    ...(bookingsEnabled ? [{ value: "bookings", label: "Booking" }] : []),
    ...(commissionEnabled ? [{ value: "commission", label: "Komisi" }] : []),
  ];

  return (
    <Page width="full">
      <PageHeader
        title="Booking & Komisi"
        description={`${outlet ? `${outlet.name} — ` : ""}jadwal layanan dan komisi staf`}
        action={tab === "bookings" ? newBooking() : undefined}
      />
      {tabs.length > 1 && <Tabs items={tabs} value={tab} onChange={setTab} />}
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {tab === "bookings" && (
        <div className="flex flex-wrap items-center gap-2">
          <ScrollFade label="Periode" activeKey={`${period.from}_${period.to}`} className="max-w-full gap-1.5">
            {PERIODS.map((p) => {
              const range = p.range();
              const active = range.from === period.from && range.to === period.to;
              return (
                <button
                  key={p.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPeriod(range)}
                  className={cn(
                    "h-10 shrink-0 rounded-xl border px-3.5 text-sm font-medium transition-colors",
                    active
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  {p.label}
                </button>
              );
            })}
          </ScrollFade>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Input
              type="date"
              aria-label="Dari tanggal"
              value={period.from}
              max={period.to || undefined}
              onChange={(e) => setPeriod((p) => ({ ...p, from: e.target.value }))}
              className="min-w-0 rounded-xl sm:w-40"
            />
            <span aria-hidden className="text-muted-foreground">
              –
            </span>
            <Input
              type="date"
              aria-label="Sampai tanggal"
              value={period.to}
              min={period.from || undefined}
              onChange={(e) => setPeriod((p) => ({ ...p, to: e.target.value }))}
              className="min-w-0 rounded-xl sm:w-40"
            />
          </div>
        </div>
      )}

      {loading || !settings ? (
        <SkeletonRegion label="Memuat booking" className="flex flex-col gap-6">
          <SkeletonStatCards count={4} className="lg:grid-cols-4" />
          <div className={GRID}>
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-48 rounded-2xl" />
            ))}
          </div>
        </SkeletonRegion>
      ) : tab === "commission" ? (
        <CommissionPanel summaries={summaries} entries={commissionRows} busy={busy} onPay={setPendingPayment} />
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title={period.from || period.to ? "Tidak ada booking pada periode ini" : "Belum ada booking"}
          description="Tambahkan jadwal layanan untuk pelanggan."
          action={newBooking("sm")}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Jadwal hari ini" value={String(counts.today)} hint="Di luar yang batal" />
            <StatCard
              label="Menunggu konfirmasi"
              value={String(counts.pending)}
              hint={counts.pending ? "Hubungi pelanggan untuk memastikan" : "Tidak ada"}
            />
            <StatCard label="Sedang dikerjakan" value={String(counts.inProgress)} />
            <StatCard label="Belum dibayar" value={String(counts.payable)} hint="Siap dibayar di kasir" />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <SearchInput
              value={query}
              onChange={setQuery}
              label="Cari booking"
              placeholder="Cari pelanggan, layanan, staf, atau nomor…"
              className="w-full xl:w-[26rem]"
            />
            <FilterChips
              label="Filter status"
              value={filter}
              onChange={setFilter}
              options={(
                [
                  ["open", "Perlu tindakan"],
                  ["pending", "Menunggu"],
                  ["confirmed", "Terkonfirmasi"],
                  ["in_progress", "Dikerjakan"],
                  ["completed", "Selesai"],
                  ["closed", "Batal / tidak hadir"],
                  ["all", "Semua"],
                ] as const
              ).map(([value, label]) => ({ value, label, count: bookings.filter((b) => matches(b, value)).length }))}
            />
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={nothingOpen ? CalendarClock : SearchX}
              title={nothingOpen ? "Tidak ada yang perlu ditindaklanjuti" : "Tidak ada booking yang cocok"}
              description={nothingOpen ? "Semua booking sudah rampung atau batal." : "Ubah kata kunci atau filter."}
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setQuery("");
                    setFilter("all");
                  }}
                >
                  Lihat semua booking
                </Button>
              }
            />
          ) : (
            days.map(([day, rows]) => (
              <section key={day} aria-label={dayTitle(day)} className="flex flex-col gap-3">
                <h2 className="flex items-baseline gap-2 text-sm font-semibold">
                  {dayTitle(day)}
                  <span className="text-xs font-normal text-muted-foreground">{rows.length} booking</span>
                </h2>
                <div className={GRID}>
                  {rows.map((booking) => (
                    <BookingCard
                      key={booking.id}
                      booking={booking}
                      busy={busy}
                      onStatus={(status) => void updateBooking(booking, status)}
                      onCancel={() => setPendingCancel(booking)}
                      onPay={() => void payBooking(booking)}
                    />
                  ))}
                </div>
              </section>
            ))
          )}
        </>
      )}

      {creating && outlet && (
        <BookingFormModal
          outletId={outlet.id}
          outletName={outlet.name}
          services={services}
          customers={customers}
          staff={staff}
          onSaved={() => void loadBookings()}
          onClose={() => setCreating(false)}
        />
      )}

      <ConfirmDialog
        open={pendingCancel !== null}
        title="Batalkan booking?"
        description={
          pendingCancel
            ? `Booking ${pendingCancel.booking_number} (${pendingCancel.customer?.name ?? "tanpa pelanggan"}) akan dibatalkan.`
            : ""
        }
        confirmLabel="Batalkan booking"
        destructive
        busy={busy}
        onConfirm={() => pendingCancel && void updateBooking(pendingCancel, "cancelled")}
        onClose={() => setPendingCancel(null)}
      />

      <ConfirmDialog
        open={pendingPayment !== null}
        title="Bayar komisi"
        description={
          pendingPayment
            ? `Tandai komisi ${pendingPayment.name} sebesar ${formatCurrency(pendingPayment.payable)} sudah dibayar? Seluruh komisi terutang dan potongannya ditutup.`
            : ""
        }
        confirmLabel="Sudah dibayar"
        busy={busy}
        onConfirm={() => void payCommission()}
        onClose={() => setPendingPayment(null)}
      />
    </Page>
  );
}
