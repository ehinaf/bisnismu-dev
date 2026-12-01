"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Plus, SearchX } from "lucide-react";
import { BookingCard } from "@/components/bookings/booking-card";
import { BookingFormModal } from "@/components/bookings/booking-form-modal";
import { BookingSummaryStrip, type SummaryKey } from "@/components/bookings/booking-summary-strip";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterChips } from "@/components/ui/filter-chips";
import { Input } from "@/components/ui/input";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { apiClient, ApiError } from "@/lib/api-client";
import {
  BOOKING_FILTERS,
  BOOKING_STATUS,
  bookingServices,
  dayTitle,
  matchesFilter,
  type BookingFilter,
} from "@/lib/bookings";
import { isCommissionable } from "@/lib/cart-lines";
import { daysAgoIso, localIsoDate, todayIso } from "@/lib/dates";
import { addMoney } from "@/lib/money";
import { useCartStore } from "@/lib/stores/cart-store";
import { toast } from "@/lib/stores/toast-store";
import type { Booking, BookingStatus, BookingSummary, CatalogItem, Customer, StaffOption } from "@/lib/types";

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3";
/** Papan jadwal dibiarkan terbuka seharian — disegarkan diam-diam. */
const REFRESH_MS = 60_000;

type Period = "all" | "today" | "tomorrow" | "week" | "custom";
type Range = { from: string; to: string };

const PERIODS: Array<{ value: Period; label: string }> = [
  { value: "all", label: "Semua tanggal" },
  { value: "today", label: "Hari ini" },
  { value: "tomorrow", label: "Besok" },
  { value: "week", label: "7 hari ke depan" },
  { value: "custom", label: "Pilih tanggal…" },
];

// daysAgoIso(-n) = n hari ke depan.
function periodRange(period: Period, custom: Range): Range {
  if (period === "today") return { from: todayIso(), to: todayIso() };
  if (period === "tomorrow") return { from: daysAgoIso(-1), to: daysAgoIso(-1) };
  if (period === "week") return { from: todayIso(), to: daysAgoIso(-6) };
  if (period === "custom") return custom;
  return { from: "", to: "" };
}

const dayStart = (iso: string) => new Date(`${iso}T00:00:00`).toISOString();
const dayEnd = (iso: string) => new Date(`${iso}T23:59:59.999`).toISOString();

export function BookingBoard({
  outlet,
  canManage,
  creating,
  onCreate,
  onCloseCreate,
}: {
  outlet: { id: string; name: string };
  canManage: boolean;
  creating: boolean;
  onCreate: () => void;
  onCloseCreate: () => void;
}) {
  const router = useRouter();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [summary, setSummary] = useState<BookingSummary | null>(null);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [services, setServices] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>("all");
  const [custom, setCustom] = useState<Range>({ from: "", to: "" });
  const [filter, setFilter] = useState<BookingFilter>("open");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Booking | null>(null);
  const [pendingCancel, setPendingCancel] = useState<Booking | null>(null);
  const latest = useRef(0);
  const { from, to } = periodRange(period, custom);

  const load = useCallback(
    async (silent = false) => {
      const request = ++latest.current;
      const params = new URLSearchParams({ outlet_id: outlet.id });
      if (from) params.set("from", dayStart(from));
      if (to) params.set("to", dayEnd(to));
      const today = new URLSearchParams({
        outlet_id: outlet.id,
        day_start: dayStart(todayIso()),
        day_end: dayEnd(todayIso()),
      });
      try {
        const [rows, counts] = await Promise.all([
          apiClient.get<Booking[]>(`/bookings?${params.toString()}`),
          apiClient.get<BookingSummary>(`/bookings/summary?${today.toString()}`),
        ]);
        if (request !== latest.current) return;
        setBookings(rows);
        setSummary(counts);
        setError(null);
      } catch (err) {
        if (request !== latest.current || silent) return;
        setBookings([]);
        setSummary(null);
        setError(err instanceof ApiError ? err.message : "Gagal memuat booking.");
      } finally {
        if (request === latest.current) setLoading(false);
      }
    },
    [outlet.id, from, to],
  );

  useEffect(() => {
    setLoading(true);
    void load();
    const timer = setInterval(() => void load(true), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const loadOptions = useCallback(async () => {
    try {
      const [staffList, itemList] = await Promise.all([
        apiClient.get<StaffOption[]>("/tenant/staff"),
        apiClient.get<CatalogItem[]>("/catalog/items"),
      ]);
      setStaff(staffList);
      setServices(itemList.filter((item) => item.item_type === "service"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal memuat daftar layanan & staf.");
    }
  }, []);

  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);

  async function updateStatus(booking: Booking, status: BookingStatus) {
    setBusy(true);
    try {
      await apiClient.patch(`/bookings/${booking.id}`, { status });
      toast.success(`Status booking: ${BOOKING_STATUS[status].label.toLowerCase()}.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal memperbarui booking.");
    } finally {
      await load(true);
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
            unit: line.item.unit,
            commissionable,
            served_by:
              commissionable && booking.assigned_to && staffIds.has(booking.assigned_to) ? booking.assigned_to : null,
          };
        }),
        customer
          ? {
              id: customer.id,
              name: customer.name ?? "Tanpa nama",
              loyalty_points: customer.loyalty_points,
              phone: customer.phone,
            }
          : null,
      );
      router.push("/transactions");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menyiapkan pembayaran booking.");
    } finally {
      setBusy(false);
    }
  }

  function pickSummary(key: SummaryKey) {
    setQuery("");
    setPeriod(key === "today" ? "today" : "all");
    setFilter(key === "today" ? "all" : key);
  }
  const activeSummary: SummaryKey | null =
    period === "today" && filter === "all"
      ? "today"
      : period === "all" && (filter === "pending" || filter === "late" || filter === "unpaid")
        ? filter
        : null;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bookings.filter(
      (b) =>
        matchesFilter(b, filter) &&
        (!q ||
          [b.booking_number, b.customer?.name, b.customer?.phone, b.assignee?.name, b.notes, bookingServices(b)].some(
            (v) => v?.toLowerCase().includes(q),
          )),
    );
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

  const nothingOpen = filter === "open" && !query.trim();

  return (
    <>
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {summary && <BookingSummaryStrip summary={summary} active={activeSummary} onSelect={pickSummary} />}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={query}
            onChange={setQuery}
            label="Cari booking"
            placeholder="Cari pelanggan, layanan, staf, atau nomor…"
            className="w-full lg:w-[26rem]"
          />
          <div className="w-full sm:w-48">
            <Select aria-label="Periode" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
              {PERIODS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          </div>
          {period === "custom" && (
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <Input
                type="date"
                aria-label="Dari tanggal"
                value={custom.from}
                max={custom.to || undefined}
                onChange={(e) => setCustom((r) => ({ ...r, from: e.target.value }))}
                className="min-w-0 rounded-xl sm:w-40"
              />
              <span aria-hidden className="text-muted-foreground">
                –
              </span>
              <Input
                type="date"
                aria-label="Sampai tanggal"
                value={custom.to}
                min={custom.from || undefined}
                onChange={(e) => setCustom((r) => ({ ...r, to: e.target.value }))}
                className="min-w-0 rounded-xl sm:w-40"
              />
            </div>
          )}
        </div>
        <FilterChips
          label="Filter status"
          value={filter}
          onChange={setFilter}
          options={BOOKING_FILTERS.map((f) => ({
            ...f,
            count: bookings.filter((b) => matchesFilter(b, f.value)).length,
          }))}
        />
      </div>

      {loading ? (
        <SkeletonRegion label="Memuat booking" className={GRID}>
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-56 rounded-2xl" />
          ))}
        </SkeletonRegion>
      ) : bookings.length === 0 ? (
        !error && (
          <EmptyState
            icon={CalendarClock}
            title={period === "all" ? "Belum ada booking" : "Tidak ada booking pada periode ini"}
            description="Tambahkan jadwal layanan untuk pelanggan."
            action={
              <Button size="sm" onClick={onCreate}>
                <Plus className="h-4 w-4" /> Booking Baru
              </Button>
            }
          />
        )
      ) : visible.length === 0 ? (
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
                  outletName={outlet.name}
                  canManage={canManage}
                  busy={busy}
                  onStatus={(status) => void updateStatus(booking, status)}
                  onEdit={() => setEditing(booking)}
                  onCancel={() => setPendingCancel(booking)}
                  onPay={() => void payBooking(booking)}
                />
              ))}
            </div>
          </section>
        ))
      )}

      {(creating || editing) && (
        <BookingFormModal
          booking={editing ?? undefined}
          outlet={outlet}
          services={services}
          staff={staff}
          onSaved={() => void load(true)}
          onClose={() => {
            setEditing(null);
            onCloseCreate();
          }}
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
        onConfirm={() => pendingCancel && void updateStatus(pendingCancel, "cancelled")}
        onClose={() => setPendingCancel(null)}
      />
    </>
  );
}
