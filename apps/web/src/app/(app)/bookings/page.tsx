"use client";

import { SkeletonRegion, SkeletonRows } from "@/components/ui/skeleton";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";
import { apiClient, ApiError } from "@/lib/api-client";
import { getUser } from "@/lib/auth";
import { formatCurrency } from "@/lib/format";
import { isCommissionable } from "@/lib/cart-lines";
import { useCartStore } from "@/lib/stores/cart-store";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import type { Booking, BookingStatus, CatalogItem, CommissionEntry, CommissionPayment, CommissionSummaryRow, Customer, PosItemOptions, StaffOption } from "@/lib/types";
import { addMoney } from "@/lib/money";

const MANAGEMENT_ROLES = ["owner", "admin", "manager"];
const BOOKING_LABEL: Record<BookingStatus, string> = { pending: "Menunggu", confirmed: "Terkonfirmasi", in_progress: "Dikerjakan", completed: "Selesai", cancelled: "Dibatalkan", no_show: "Tidak hadir" };
const PAYABLE_STATUSES: BookingStatus[] = ["confirmed", "in_progress", "completed"];

export default function BookingsPage() {
  const router = useRouter();
  const outlet = useActiveOutlet();
  const settings = useBusinessSettings();
  const bookingsEnabled = !!settings?.enable_bookings;
  const commissionEnabled = !!settings?.enable_commission;
  const [ready, setReady] = useState(false);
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bookingModal, setBookingModal] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [staffId, setStaffId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [variants, setVariants] = useState<PosItemOptions["variants"]>([]);
  const [variantId, setVariantId] = useState("");
  const [pendingPayment, setPendingPayment] = useState<CommissionSummaryRow | null>(null);

  useEffect(() => {
    const user = getUser();
    if (!user || !MANAGEMENT_ROLES.includes(user.role)) {
      router.replace("/transactions");
      return;
    }
    setReady(true);
  }, [router]);

  const loadBookings = useCallback(async () => {
    if (!outlet || !bookingsEnabled) return;
    const params = new URLSearchParams({ outlet_id: outlet.id });
    if (fromDate) params.set("from", new Date(`${fromDate}T00:00:00`).toISOString());
    if (toDate) params.set("to", new Date(`${toDate}T23:59:59.999`).toISOString());
    setBookings(await apiClient.get<Booking[]>(`/bookings?${params.toString()}`));
  }, [outlet, bookingsEnabled, fromDate, toDate]);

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
    } finally { setLoading(false); }
  }, [loadBookings, loadCommission]);

  useEffect(() => { if (ready && settings) void load(); }, [ready, settings, load]);

  // Layanan bervarian harus dipilih variannya supaya harga & pembayaran cocok.
  useEffect(() => {
    setVariants([]);
    setVariantId("");
    if (!serviceId) return;
    let active = true;
    apiClient.get<PosItemOptions>(`/catalog/items/${serviceId}/pos-options`).then((options) => {
      if (active) setVariants(options.variants);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [serviceId]);

  async function createBooking() {
    if (!outlet || !scheduledAt || !serviceId || (variants.length > 0 && !variantId)) return;
    setSaving(true); setError(null);
    try {
      await apiClient.post("/bookings", {
        outlet_id: outlet.id,
        customer_id: customerId || undefined,
        assigned_to: staffId || undefined,
        scheduled_at: new Date(scheduledAt).toISOString(),
        items: [{ item_id: serviceId, variant_id: variantId || undefined, quantity: 1 }],
      });
      setBookingModal(false); setScheduledAt(""); setCustomerId(""); setStaffId(""); setServiceId("");
      toast.success("Booking dibuat.");
      await loadBookings();
    } catch (err) { setError(err instanceof ApiError ? err.message : "Gagal membuat booking."); }
    finally { setSaving(false); }
  }

  async function updateBooking(booking: Booking, status: BookingStatus) {
    setError(null);
    try {
      await apiClient.patch(`/bookings/${booking.id}`, { status });
      toast.success(`Status booking ${BOOKING_LABEL[status].toLowerCase()}.`);
      await loadBookings();
    } catch (err) { setError(err instanceof ApiError ? err.message : "Gagal memperbarui booking."); }
  }

  // Isi keranjang kasir dengan layanan booking, lalu bayar seperti penjualan biasa.
  async function payBooking(booking: Booking) {
    const cart = useCartStore.getState();
    if (cart.items.length > 0 && cart.booking?.id !== booking.id) {
      toast.error("Selesaikan atau kosongkan keranjang kasir terlebih dahulu.");
      return;
    }
    setError(null);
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
            served_by: commissionable && booking.assigned_to && staffIds.has(booking.assigned_to) ? booking.assigned_to : null,
          };
        }),
        customer ? { id: customer.id, name: customer.name ?? "Tanpa nama", loyalty_points: customer.loyalty_points } : null,
      );
      router.push("/transactions");
    } catch (err) { setError(err instanceof ApiError ? err.message : "Gagal menyiapkan pembayaran booking."); }
  }

  async function payCommission() {
    if (!pendingPayment) return;
    setSaving(true); setError(null);
    try {
      const result = await apiClient.post<CommissionPayment>("/commissions/pay", { user_id: pendingPayment.user_id, amount: Number(pendingPayment.payable) });
      toast.success(`Komisi ${pendingPayment.name} ${formatCurrency(result.amount)} dicatat sebagai dibayar.`);
    } catch (err) { setError(err instanceof ApiError ? err.message : "Gagal mencatat pembayaran komisi."); }
    finally {
      setPendingPayment(null);
      setSaving(false);
      await loadCommission().catch(() => undefined);
    }
  }

  if (!ready) return null;

  const newBookingButton = (size?: "sm") => (
    <Button size={size} disabled={!outlet} onClick={() => { setError(null); setBookingModal(true); }}>
      <Plus className="h-4 w-4" /> Booking Baru
    </Button>
  );
  const tabs = [
    ...(bookingsEnabled ? [{ value: "bookings", label: "Booking" }] : []),
    ...(commissionEnabled ? [{ value: "commission", label: "Komisi" }] : []),
  ];

  if (settings && !bookingsEnabled && !commissionEnabled) {
    return (
      <Page width="wide">
        <PageHeader title="Booking & Komisi" />
        <EmptyState icon={CalendarClock} title="Fitur belum aktif" description="Aktifkan Booking layanan atau Komisi staf di Pengaturan → Fitur." />
      </Page>
    );
  }

  return (
    <Page width="wide">
      <PageHeader title="Booking & Komisi" description={`Jadwal layanan dan komisi staf${outlet ? ` · ${outlet.name}` : ""}`} action={tab === "bookings" ? newBookingButton() : undefined} />
      <Tabs items={tabs} value={tab} onChange={setTab} />
      {error && !bookingModal && <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      {tab === "bookings" && (
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex flex-col gap-1"><Label htmlFor="booking-from">Dari tanggal</Label><Input id="booking-from" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></div>
          <div className="flex flex-col gap-1"><Label htmlFor="booking-to">Sampai tanggal</Label><Input id="booking-to" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></div>
        </div>
      )}

      {loading || !settings ? <SkeletonRegion label="Memuat booking"><SkeletonRows rows={5} className="rounded-lg border border-border bg-card" /></SkeletonRegion> : tab === "bookings" ? (
        bookings.length === 0 ? (
          <EmptyState icon={CalendarClock} title="Belum ada booking" description="Tambahkan jadwal layanan untuk pelanggan." action={newBookingButton("sm")} />
        ) : (
          <div className="flex flex-col gap-3">
            {bookings.map((booking) => (
              <Card key={booking.id}>
                <CardContent className="flex flex-col gap-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{booking.booking_number}</p>
                      <p className="text-sm text-muted-foreground">{new Date(booking.scheduled_at).toLocaleString("id-ID")} · {booking.duration_minutes} menit</p>
                      <p className="text-sm">{booking.customer?.name ?? "Tanpa pelanggan"}{booking.assignee ? ` · ${booking.assignee.name}` : ""}</p>
                    </div>
                    <div className="flex gap-2">
                      {booking.transaction_id && <Badge variant="success">Dibayar</Badge>}
                      <Badge variant={booking.status === "completed" ? "success" : booking.status === "cancelled" || booking.status === "no_show" ? "muted" : booking.status === "in_progress" ? "info" : "warning"}>{BOOKING_LABEL[booking.status]}</Badge>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground">{booking.items.map((line) => `${line.item.name}${line.variant ? ` · ${line.variant.name}` : ""}`).join(", ")}</p>
                  {!booking.transaction_id && (
                    <div className="flex flex-wrap justify-end gap-2">
                      {booking.status === "pending" && <Button size="sm" variant="outline" onClick={() => void updateBooking(booking, "confirmed")}>Konfirmasi</Button>}
                      {booking.status === "confirmed" && <Button size="sm" variant="outline" onClick={() => void updateBooking(booking, "in_progress")}>Mulai layanan</Button>}
                      {["pending", "confirmed", "in_progress"].includes(booking.status) && <Button size="sm" variant="outline" onClick={() => void updateBooking(booking, "cancelled")}>Batalkan</Button>}
                      {PAYABLE_STATUSES.includes(booking.status) && <Button size="sm" onClick={() => void payBooking(booking)}>Bayar di kasir</Button>}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : summaries.length === 0 ? (
        <EmptyState icon={CalendarClock} title="Belum ada komisi" description="Komisi tercatat setelah transaksi layanan selesai dibayar." />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {summaries.map((row) => {
              const payable = Number(row.payable);
              return (
                <Card key={row.user_id}>
                  <CardContent className="flex flex-col gap-2 p-4">
                    <p className="font-semibold">{row.name}</p>
                    <p className="text-xs text-muted-foreground">Bersih {formatCurrency(row.balance)} · Dibayar {formatCurrency(row.paid)}</p>
                    <p className={`text-lg font-bold tabular-nums ${payable < 0 ? "text-destructive" : ""}`}>
                      {payable < 0 ? `Potongan ${formatCurrency(-payable)}` : `Terutang ${formatCurrency(row.payable)}`}
                    </p>
                    {payable < 0 && <p className="text-xs text-muted-foreground">Dipotong otomatis dari komisi berikutnya.</p>}
                    {payable > 0 && <Button size="sm" disabled={saving} onClick={() => setPendingPayment(row)}>Bayar</Button>}
                  </CardContent>
                </Card>
              );
            })}
          </div>
          {commissionRows.length > 0 && (
            <Card>
              <CardContent className="divide-y divide-border p-0">
                {commissionRows.map((entry) => (
                  <div key={entry.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{entry.user.name} · {entry.transaction_item.item?.name ?? "Item dihapus"}</span>
                      <span className="block text-xs text-muted-foreground">{entry.transaction_item.transaction.transaction_number} · {new Date(entry.created_at).toLocaleDateString("id-ID")}</span>
                    </span>
                    <span className={`text-sm font-semibold tabular-nums ${Number(entry.amount) < 0 ? "text-destructive" : ""}`}>{formatCurrency(entry.amount)}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <ConfirmDialog
        open={pendingPayment !== null}
        title="Bayar komisi"
        description={pendingPayment ? `Tandai komisi ${pendingPayment.name} sebesar ${formatCurrency(pendingPayment.payable)} sudah dibayar? Seluruh komisi terutang dan potongannya ditutup.` : ""}
        confirmLabel="Sudah dibayar"
        busy={saving}
        onConfirm={() => void payCommission()}
        onClose={() => setPendingPayment(null)}
      />

      <Modal open={bookingModal} onClose={() => setBookingModal(false)} title="Booking baru">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5"><Label htmlFor="booking-service">Layanan</Label><Select id="booking-service" value={serviceId} onChange={(event) => setServiceId(event.target.value)}><option value="">Pilih layanan</option>{services.map((item) => <option key={item.id} value={item.id}>{item.name} · {formatCurrency(item.base_price)}</option>)}</Select></div>
          {variants.length > 0 && <div className="flex flex-col gap-1.5"><Label htmlFor="booking-variant">Varian</Label><Select id="booking-variant" value={variantId} onChange={(event) => setVariantId(event.target.value)}><option value="">Pilih varian</option>{variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name}</option>)}</Select></div>}
          <div className="flex flex-col gap-1.5"><Label htmlFor="booking-time">Jadwal</Label><Input id="booking-time" type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="booking-customer">Pelanggan (opsional)</Label><Select id="booking-customer" value={customerId} onChange={(event) => setCustomerId(event.target.value)}><option value="">Tanpa pelanggan</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name ?? customer.phone ?? "Pelanggan"}</option>)}</Select></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="booking-staff">Staf (opsional)</Label><Select id="booking-staff" value={staffId} onChange={(event) => setStaffId(event.target.value)}><option value="">Belum ditugaskan</option>{staff.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</Select></div>
          {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setBookingModal(false)}>Batal</Button><Button disabled={saving || !scheduledAt || !serviceId || (variants.length > 0 && !variantId)} onClick={() => void createBooking()}>{saving ? "Menyimpan..." : "Simpan booking"}</Button></div>
        </div>
      </Modal>
    </Page>
  );
}
