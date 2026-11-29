"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { useActiveOutlet } from "@/lib/stores/outlet-store";
import { toast } from "@/lib/stores/toast-store";
import type { Booking, BookingStatus, BusinessUser, CommissionEntry, CommissionSummaryRow, Customer, ItemDetail } from "@/lib/types";

const MANAGEMENT_ROLES = ["owner", "admin", "manager"];
const BOOKING_LABEL: Record<BookingStatus, string> = { pending: "Menunggu", confirmed: "Terkonfirmasi", in_progress: "Dikerjakan", completed: "Selesai", cancelled: "Dibatalkan", no_show: "Tidak hadir" };

export default function BookingsPage() {
  const router = useRouter();
  const outlet = useActiveOutlet();
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState("bookings");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [commissionRows, setCommissionRows] = useState<CommissionEntry[]>([]);
  const [summaries, setSummaries] = useState<CommissionSummaryRow[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [staff, setStaff] = useState<BusinessUser[]>([]);
  const [services, setServices] = useState<ItemDetail[]>([]);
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
  const [selectedCommissionIds, setSelectedCommissionIds] = useState<string[]>([]);

  useEffect(() => {
    const user = getUser();
    if (!user || !MANAGEMENT_ROLES.includes(user.role)) {
      router.replace("/transactions");
      return;
    }
    setReady(true);
  }, [router]);

  const loadBookings = useCallback(async () => {
    if (!outlet) return;
    const params = new URLSearchParams({ outlet_id: outlet.id });
    if (fromDate) params.set("from", new Date(`${fromDate}T00:00:00`).toISOString());
    if (toDate) params.set("to", new Date(`${toDate}T23:59:59.999`).toISOString());
    setBookings(await apiClient.get<Booking[]>(`/bookings?${params.toString()}`));
  }, [outlet, fromDate, toDate]);

  const loadCommission = useCallback(async () => {
    const [entries, summary] = await Promise.all([
      apiClient.get<CommissionEntry[]>("/commissions"),
      apiClient.get<CommissionSummaryRow[]>("/commissions/summary"),
    ]);
    setCommissionRows(entries);
    setSummaries(summary);
    setSelectedCommissionIds((current) => current.filter((id) => entries.some((entry) => entry.id === id && !entry.is_paid && Number(entry.amount) > 0)));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [customerList, staffList, itemList] = await Promise.all([
        apiClient.get<Customer[]>("/customers"),
        apiClient.get<BusinessUser[]>("/tenant/users"),
        apiClient.get<ItemDetail[]>("/catalog/items"),
      ]);
      setCustomers(customerList);
      setStaff(staffList.filter((user) => user.is_active));
      setServices(itemList.filter((item) => item.item_type === "service" && item.is_active));
      await Promise.all([loadBookings(), loadCommission()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat booking dan komisi.");
    } finally { setLoading(false); }
  }, [loadBookings, loadCommission]);

  useEffect(() => { if (ready) void load(); }, [ready, load]);

  async function createBooking() {
    if (!outlet || !scheduledAt || !serviceId) return;
    setSaving(true); setError(null);
    try {
      await apiClient.post("/bookings", {
        outlet_id: outlet.id,
        customer_id: customerId || undefined,
        assigned_to: staffId || undefined,
        scheduled_at: new Date(scheduledAt).toISOString(),
        items: [{ item_id: serviceId, quantity: 1 }],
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

  async function payCommission() {
    if (!selectedCommissionIds.length) return;
    setSaving(true); setError(null);
    try {
      await apiClient.post("/commissions/pay", { entry_ids: selectedCommissionIds });
      setSelectedCommissionIds([]);
      toast.success("Komisi ditandai telah dibayar.");
      await loadCommission();
    } catch (err) { setError(err instanceof ApiError ? err.message : "Gagal mencatat pembayaran komisi."); }
    finally { setSaving(false); }
  }

  const payableTotal = useMemo(() => commissionRows.filter((entry) => selectedCommissionIds.includes(entry.id)).reduce((sum, entry) => sum + Number(entry.amount), 0), [commissionRows, selectedCommissionIds]);

  if (!ready) return null;

  return (
    <Page width="wide">
      <PageHeader title="Booking & Komisi" description={`Jadwal layanan dan komisi staf${outlet ? ` · ${outlet.name}` : ""}`} action={tab === "bookings" ? <Button disabled={!outlet} onClick={() => setBookingModal(true)}><Plus className="h-4 w-4" /> Booking Baru</Button> : <Button disabled={!selectedCommissionIds.length || saving} onClick={() => void payCommission()}>{saving ? "Menyimpan..." : `Bayar terpilih${payableTotal ? ` · ${formatCurrency(payableTotal)}` : ""}`}</Button>} />
      <Tabs items={[{ value: "bookings", label: "Booking" }, { value: "commission", label: "Komisi" }]} value={tab} onChange={setTab} />
      {error && <p className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
      {tab === "bookings" && <div className="flex flex-col gap-3 sm:flex-row"><div className="flex flex-col gap-1"><Label htmlFor="booking-from">Dari tanggal</Label><Input id="booking-from" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></div><div className="flex flex-col gap-1"><Label htmlFor="booking-to">Sampai tanggal</Label><Input id="booking-to" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></div></div>}
      {loading ? <p className="text-sm text-muted-foreground">Memuat data...</p> : tab === "bookings" ? (
        bookings.length === 0 ? <EmptyState icon={CalendarClock} title="Belum ada booking" description="Tambahkan jadwal layanan untuk pelanggan." action={<Button size="sm" disabled={!outlet} onClick={() => setBookingModal(true)}><Plus className="h-4 w-4" /> Booking Baru</Button>} /> : <div className="flex flex-col gap-3">{bookings.map((booking) => <Card key={booking.id}><CardContent className="flex flex-col gap-3 p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{booking.booking_number}</p><p className="text-sm text-muted-foreground">{new Date(booking.scheduled_at).toLocaleString("id-ID")} · {booking.duration_minutes} menit</p><p className="text-sm">{booking.customer?.name ?? "Tanpa pelanggan"}{booking.assignee ? ` · ${booking.assignee.name}` : ""}</p></div><Badge variant={booking.status === "completed" ? "success" : booking.status === "cancelled" || booking.status === "no_show" ? "muted" : booking.status === "in_progress" ? "info" : "warning"}>{BOOKING_LABEL[booking.status]}</Badge></div><p className="text-sm text-muted-foreground">{booking.items.map((line) => `${line.item.name}${line.variant ? ` · ${line.variant.name}` : ""}`).join(", ")}</p>{!booking.transaction_id && <div className="flex flex-wrap justify-end gap-2">{booking.status === "pending" && <Button size="sm" variant="outline" onClick={() => void updateBooking(booking, "confirmed")}>Konfirmasi</Button>}{booking.status === "confirmed" && <Button size="sm" onClick={() => void updateBooking(booking, "in_progress")}>Mulai layanan</Button>}{booking.status === "in_progress" && <Button size="sm" onClick={() => void updateBooking(booking, "completed")}>Tandai selesai</Button>}{(booking.status === "pending" || booking.status === "confirmed") && <Button size="sm" variant="outline" onClick={() => void updateBooking(booking, "cancelled")}>Batalkan</Button>}</div>}</CardContent></Card>)}</div>
      ) : (
        <div className="flex flex-col gap-4">{summaries.length > 0 && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{summaries.map((row) => <Card key={row.user_id}><CardContent className="p-4"><p className="font-semibold">{row.name}</p><p className="text-xs text-muted-foreground">Bersih {formatCurrency(row.balance)} · Dibayar {formatCurrency(row.paid)}</p><p className="mt-2 text-lg font-bold">Terutang {formatCurrency(row.payable)}</p></CardContent></Card>)}</div>}{commissionRows.filter((entry) => !entry.is_paid).length === 0 ? <EmptyState icon={CalendarClock} title="Belum ada komisi" description="Komisi tercatat setelah transaksi layanan selesai dibayar." /> : <Card><CardContent className="divide-y divide-border p-0">{commissionRows.filter((entry) => !entry.is_paid).map((entry) => <label key={entry.id} className="flex items-center gap-3 px-4 py-3"><input type="checkbox" checked={selectedCommissionIds.includes(entry.id)} disabled={Number(entry.amount) <= 0} onChange={(event) => setSelectedCommissionIds((current) => event.target.checked ? [...current, entry.id] : current.filter((id) => id !== entry.id))} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{entry.user.name} · {entry.transaction_item.item?.name ?? "Item dihapus"}</span><span className="block text-xs text-muted-foreground">{entry.transaction_item.transaction.transaction_number} · {new Date(entry.created_at).toLocaleDateString("id-ID")}</span></span><span className={`text-sm font-semibold tabular-nums ${Number(entry.amount) < 0 ? "text-destructive" : ""}`}>{formatCurrency(entry.amount)}</span></label>)}</CardContent></Card>}</div>
      )}

      <Modal open={bookingModal} onClose={() => setBookingModal(false)} title="Booking baru"><div className="flex flex-col gap-3"><div className="flex flex-col gap-1.5"><Label htmlFor="booking-service">Layanan</Label><Select id="booking-service" value={serviceId} onChange={(event) => setServiceId(event.target.value)}><option value="">Pilih layanan</option>{services.map((item) => <option key={item.id} value={item.id}>{item.name} · {formatCurrency(item.base_price)}</option>)}</Select></div><div className="flex flex-col gap-1.5"><Label htmlFor="booking-time">Jadwal</Label><Input id="booking-time" type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} /></div><div className="flex flex-col gap-1.5"><Label htmlFor="booking-customer">Pelanggan (opsional)</Label><Select id="booking-customer" value={customerId} onChange={(event) => setCustomerId(event.target.value)}><option value="">Tanpa pelanggan</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name ?? customer.phone ?? "Pelanggan"}</option>)}</Select></div><div className="flex flex-col gap-1.5"><Label htmlFor="booking-staff">Staf (opsional)</Label><Select id="booking-staff" value={staffId} onChange={(event) => setStaffId(event.target.value)}><option value="">Belum ditugaskan</option>{staff.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</Select></div><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setBookingModal(false)}>Batal</Button><Button disabled={saving || !scheduledAt || !serviceId} onClick={() => void createBooking()}>{saving ? "Menyimpan..." : "Simpan booking"}</Button></div></div></Modal>
    </Page>
  );
}
