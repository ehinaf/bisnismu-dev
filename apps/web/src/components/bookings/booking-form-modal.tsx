"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Plus, UserRound, X } from "lucide-react";
import { CustomerPickerModal } from "@/components/pos/customer-picker-modal";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { NumberStepper } from "@/components/ui/number-stepper";
import { Select } from "@/components/ui/select";
import { apiClient, ApiError } from "@/lib/api-client";
import { bookingEnd, catalogDuration, durationLabel, staffConflicts, timeOf } from "@/lib/bookings";
import { daysAgoIso, localIsoDate, todayIso } from "@/lib/dates";
import { formatCurrency } from "@/lib/format";
import { addMoney, multiplyMoney } from "@/lib/money";
import { toast } from "@/lib/stores/toast-store";
import { cn } from "@/lib/utils";
import type { Booking, CatalogItem, PosItemOptions, StaffOption } from "@/lib/types";

type Variants = PosItemOptions["variants"];
type DurationUnit = "minute" | "hour" | "day";

const UNIT_MINUTES: Record<DurationUnit, number> = { minute: 1, hour: 60, day: 1440 };
/** Layanan terpanjang yang masih diperiksa bentrok ke belakang (hari). */
const CONFLICT_LOOKBACK_DAYS = 14;

/** Item katalog, atau item lama dari booking bila sudah tidak ada di katalog. */
interface ServiceInfo {
  name: string;
  base_price: string;
  duration_minutes?: number | null;
  variant_count?: number;
}

interface ServiceLine {
  item_id: string;
  variant_id: string;
  quantity: number;
}

/** Satuan terbesar yang pas: 4320 → 3 hari, 90 → 90 menit. */
function splitDuration(minutes: number): { value: string; unit: DurationUnit } {
  const unit: DurationUnit = minutes % 1440 === 0 ? "day" : minutes % 60 === 0 ? "hour" : "minute";
  return { value: String(minutes / UNIT_MINUTES[unit]), unit };
}

/** Jam bulat berikutnya — titik awal yang masuk akal untuk jadwal baru. */
function nextSlot() {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return { date: localIsoDate(d), time: timeOf(d).replace(".", ":") };
}

function initialSchedule(booking?: Booking) {
  if (!booking) return nextSlot();
  const d = new Date(booking.scheduled_at);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { date: localIsoDate(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

const toItems = (lines: ServiceLine[]) =>
  lines.map((l) => ({ item_id: l.item_id, variant_id: l.variant_id || undefined, quantity: l.quantity }));

const chip = (active: boolean) =>
  cn(
    "inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    active
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
  );

export function BookingFormModal({
  booking,
  outlet,
  services,
  staff,
  onSaved,
  onClose,
}: {
  /** Terisi = ubah / jadwal ulang booking ini. */
  booking?: Booking;
  outlet: { id: string; name: string };
  services: CatalogItem[];
  staff: StaffOption[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const editing = !!booking;
  const [initial] = useState(() => ({
    ...initialSchedule(booking),
    customer: booking?.customer
      ? { id: booking.customer.id, name: booking.customer.name ?? booking.customer.phone ?? "Pelanggan" }
      : null,
    staffId: booking?.assigned_to ?? "",
    notes: booking?.notes ?? "",
    lines: (booking?.items ?? []).map((line) => ({
      item_id: line.item_id,
      variant_id: line.variant_id ?? "",
      quantity: Number(line.quantity),
    })),
  }));
  const [lines, setLines] = useState<ServiceLine[]>(initial.lines);
  const [variants, setVariants] = useState<Record<string, Variants>>({});
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  // null = ikut durasi layanan di katalog.
  const [manual, setManual] = useState(() => (booking ? splitDuration(booking.duration_minutes) : null));
  const [customer, setCustomer] = useState(initial.customer);
  const [picking, setPicking] = useState(false);
  const [staffId, setStaffId] = useState(initial.staffId);
  const [notes, setNotes] = useState(initial.notes);
  const [nearby, setNearby] = useState<Booking[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const requested = useRef(new Set<string>());

  // Layanan lama yang sudah dinonaktifkan tetap tampil dari data booking-nya.
  const serviceOf = (id: string): ServiceInfo | undefined =>
    services.find((s) => s.id === id) ?? booking?.items.find((line) => line.item_id === id)?.item;
  const linesChanged = JSON.stringify(lines) !== JSON.stringify(initial.lines);
  const autoMinutes = catalogDuration(lines.map((l) => serviceOf(l.item_id)?.duration_minutes));
  const duration = manual ?? splitDuration(autoMinutes);
  const minutes = Math.round(Number(duration.value.replace(",", ".")) * UNIT_MINUTES[duration.unit]);
  const validMinutes = Number.isFinite(minutes) && minutes >= 1;
  const start = date && time ? new Date(`${date}T${time}`) : null;
  const end = start && validMinutes ? bookingEnd(start, minutes) : null;
  const inPast = !editing && !!start && start.getTime() < Date.now() - 15 * 60_000;

  const estimate = addMoney(
    0,
    ...lines.map((l) => {
      const variant = variants[l.item_id]?.find((v) => v.id === l.variant_id);
      const adjustment =
        variant?.price_adjustment ??
        booking?.items.find((line) => line.variant_id && line.variant_id === l.variant_id)?.variant?.price_adjustment;
      return multiplyMoney(addMoney(serviceOf(l.item_id)?.base_price ?? 0, adjustment ?? 0), l.quantity);
    }),
  );

  // Jadwal lain di sekitar waktu ini, untuk memperingatkan staf yang bentrok.
  const endDay = end ? localIsoDate(end) : date;
  useEffect(() => {
    if (!date) return;
    let active = true;
    const from = new Date(`${date}T00:00:00`);
    from.setDate(from.getDate() - CONFLICT_LOOKBACK_DAYS);
    const to = new Date(`${endDay}T23:59:59.999`);
    const params = new URLSearchParams({ outlet_id: outlet.id, from: from.toISOString(), to: to.toISOString() });
    apiClient
      .get<Booking[]>(`/bookings?${params.toString()}`)
      .then((rows) => active && setNearby(rows))
      // Tanpa data ini hanya peringatannya yang hilang; menyimpan tetap bisa.
      .catch(() => active && setNearby([]));
    return () => {
      active = false;
    };
  }, [outlet.id, date, endDay]);

  const conflictsOf = (userId: string) =>
    start && validMinutes ? staffConflicts(nearby, userId, start, minutes, booking?.id) : [];
  const conflicts = staffId ? conflictsOf(staffId) : [];
  const staffName = staff.find((s) => s.id === staffId)?.name ?? booking?.assignee?.name;

  // Layanan bervarian harus dipilih variannya supaya harga & pembayaran cocok.
  function loadVariants(itemId: string) {
    if (requested.current.has(itemId)) return;
    requested.current.add(itemId);
    apiClient
      .get<PosItemOptions>(`/catalog/items/${itemId}/pos-options`)
      .then((options) => setVariants((all) => ({ ...all, [itemId]: options.variants })))
      .catch(() => {
        requested.current.delete(itemId);
        toast.error("Gagal memuat varian layanan. Hapus lalu pilih lagi layanannya.");
      });
  }

  // Varian layanan yang sudah ada di booking perlu dimuat supaya pilihannya tampil.
  useEffect(() => {
    for (const line of initial.lines) if (line.variant_id) loadVariants(line.item_id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addService(itemId: string) {
    if (!itemId) return;
    const item = serviceOf(itemId);
    setError(null);
    setLines((all) => {
      // Layanan tanpa varian yang dipilih lagi cukup menambah jumlahnya.
      const same = item?.variant_count ? -1 : all.findIndex((l) => l.item_id === itemId);
      if (same >= 0) return all.map((l, i) => (i === same ? { ...l, quantity: l.quantity + 1 } : l));
      return [...all, { item_id: itemId, variant_id: "", quantity: 1 }];
    });
    if (item?.variant_count) loadVariants(itemId);
  }

  const updateLine = (index: number, patch: Partial<ServiceLine>) =>
    setLines((all) => all.map((l, i) => (i === index ? { ...l, ...patch } : l)));

  const dirty =
    (editing ? linesChanged : lines.length > 0) ||
    date !== initial.date ||
    time !== initial.time ||
    staffId !== initial.staffId ||
    notes !== initial.notes ||
    customer?.id !== initial.customer?.id ||
    (!!manual && (!booking || minutes !== booking.duration_minutes));

  const requestClose = () => (dirty ? setConfirmDiscard(true) : onClose());

  function validate() {
    if (lines.length === 0) return "Tambahkan minimal satu layanan.";
    for (const line of lines) {
      const item = serviceOf(line.item_id);
      if (item?.variant_count && !line.variant_id) return `Pilih varian untuk ${item.name}.`;
    }
    if (!start) return "Isi tanggal dan jam.";
    if (!validMinutes) return "Durasi harus lebih dari 0.";
    return null;
  }

  async function handleSubmit() {
    const problem = validate();
    setError(problem);
    if (problem || !start) return;
    setSaving(true);
    try {
      if (booking) {
        // Hanya yang berubah — staf yang sudah nonaktif tidak boleh menggagalkan jadwal ulang.
        const changes = {
          ...(date !== initial.date || time !== initial.time ? { scheduled_at: start.toISOString() } : {}),
          ...(minutes !== booking.duration_minutes ? { duration_minutes: minutes } : {}),
          ...(staffId !== initial.staffId ? { assigned_to: staffId || null } : {}),
          ...(customer?.id !== initial.customer?.id ? { customer_id: customer?.id ?? null } : {}),
          ...(notes !== initial.notes ? { notes: notes.trim() || null } : {}),
          ...(linesChanged ? { items: toItems(lines) } : {}),
        };
        if (Object.keys(changes).length > 0) {
          await apiClient.patch(`/bookings/${booking.id}`, changes);
          toast.success("Booking diperbarui.");
          onSaved();
        }
      } else {
        await apiClient.post("/bookings", {
          outlet_id: outlet.id,
          customer_id: customer?.id,
          assigned_to: staffId || undefined,
          scheduled_at: start.toISOString(),
          duration_minutes: minutes,
          notes: notes.trim() || undefined,
          items: toItems(lines),
        });
        toast.success("Booking dibuat.");
        onSaved();
      }
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal menyimpan booking.");
    } finally {
      setSaving(false);
    }
  }

  const dateShortcuts = [
    { label: "Hari ini", value: todayIso() },
    { label: "Besok", value: daysAgoIso(-1) },
  ];

  return (
    <>
      <Modal
        open
        onClose={requestClose}
        title={editing ? "Ubah booking" : "Booking Baru"}
        description={booking ? `${booking.booking_number} · ${outlet.name}` : outlet.name}
        className="sm:max-w-3xl"
        bodyClassName="p-0"
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!saving) void handleSubmit();
          }}
        >
          <div className="grid gap-x-6 gap-y-5 p-5 md:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Label htmlFor="booking-service">Layanan</Label>
                <>
                    {lines.length > 0 && (
                      <ul className="flex flex-col gap-2">
                        {lines.map((line, index) => {
                          const item = serviceOf(line.item_id);
                          const options = variants[line.item_id];
                          return (
                            <li
                              key={`${line.item_id}-${index}`}
                              className="flex flex-col gap-2 rounded-xl bg-muted/50 p-3"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 leading-tight">
                                  <p className="truncate text-sm font-semibold">{item?.name}</p>
                                  <p className="mt-0.5 text-xs text-muted-foreground">
                                    {formatCurrency(item?.base_price ?? 0)}
                                    {item?.duration_minutes ? ` · ${durationLabel(item.duration_minutes)}` : ""}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  aria-label={`Hapus ${item?.name}`}
                                  onClick={() => setLines((all) => all.filter((_, i) => i !== index))}
                                  className="-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <NumberStepper
                                  id={`booking-qty-${index}`}
                                  label={`jumlah ${item?.name}`}
                                  value={line.quantity}
                                  min={1}
                                  max={99}
                                  onChange={(quantity) => updateLine(index, { quantity })}
                                />
                                {!!item?.variant_count && (
                                  <div className="min-w-[9rem] flex-1">
                                    <Select
                                      aria-label={`Varian ${item.name}`}
                                      disabled={!options}
                                      value={line.variant_id}
                                      onChange={(e) => updateLine(index, { variant_id: e.target.value })}
                                    >
                                      <option value="">{options ? "Pilih varian" : "Memuat varian…"}</option>
                                      {options?.map((v) => (
                                        <option key={v.id} value={v.id}>
                                          {v.name}
                                        </option>
                                      ))}
                                    </Select>
                                  </div>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    <Select id="booking-service" value="" onChange={(e) => addService(e.target.value)}>
                      <option value="">{lines.length ? "Tambah layanan lain" : "Pilih layanan"}</option>
                      {services.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} · {formatCurrency(item.base_price)}
                          {item.duration_minutes ? ` · ${durationLabel(item.duration_minutes)}` : ""}
                        </option>
                      ))}
                    </Select>
                    {services.length === 0 && (
                      <p className="text-xs text-warning">
                        Belum ada produk berjenis Jasa. Minta pemilik atau manajer menambahkannya di menu Produk.
                      </p>
                    )}
                    {editing && linesChanged && (
                      <p className="text-xs text-muted-foreground">
                        Layanan diganti saat disimpan. Pengerja tiap layanan tetap dipilih saat membayar di kasir.
                      </p>
                    )}
                </>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium leading-none">Pelanggan (opsional)</span>
                <button
                  type="button"
                  onClick={() => setPicking(true)}
                  className="flex h-11 items-center gap-3 rounded-xl border border-input bg-card px-3 text-left text-sm transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <UserRound aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className={cn("min-w-0 flex-1 truncate", !customer && "text-muted-foreground")}>
                    {customer?.name ?? "Cari atau tambah pelanggan"}
                  </span>
                  <span className="shrink-0 text-xs font-medium text-primary">{customer ? "Ganti" : "Pilih"}</span>
                </button>
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="booking-notes">Catatan (opsional)</Label>
                <textarea
                  id="booking-notes"
                  rows={3}
                  maxLength={2000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="mis. Keluhan: rem bunyi · minta teknisi yang sama"
                  className="w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            </div>

            <div className="flex min-w-0 flex-col gap-5">
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-sm font-medium leading-none">Jadwal</legend>
                <div className="flex flex-wrap gap-1.5">
                  {dateShortcuts.map((d) => (
                    <button
                      key={d.label}
                      type="button"
                      aria-pressed={date === d.value}
                      onClick={() => setDate(d.value)}
                      className={chip(date === d.value)}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-[3fr_2fr] gap-2">
                  <Input type="date" aria-label="Tanggal" value={date} onChange={(e) => setDate(e.target.value)} />
                  <Input type="time" aria-label="Jam mulai" value={time} onChange={(e) => setTime(e.target.value)} />
                </div>
                {inPast && <p className="text-xs text-warning">Waktu ini sudah lewat.</p>}
              </fieldset>

              <div className="flex flex-col gap-2">
                <Label htmlFor="booking-duration">Perkiraan lama</Label>
                <div className="grid grid-cols-[2fr_3fr] gap-2">
                  <Input
                    id="booking-duration"
                    inputMode="decimal"
                    value={duration.value}
                    onChange={(e) =>
                      setManual({ unit: duration.unit, value: e.target.value.replace(/[^\d.,]/g, "") })
                    }
                  />
                  <Select
                    aria-label="Satuan lama"
                    value={duration.unit}
                    onChange={(e) => setManual({ value: duration.value, unit: e.target.value as DurationUnit })}
                  >
                    <option value="minute">menit</option>
                    <option value="hour">jam</option>
                    <option value="day">hari</option>
                  </Select>
                </div>
                <p className="text-xs text-muted-foreground">
                  {start && end
                    ? `Selesai sekitar ${
                        end.toDateString() === start.toDateString()
                          ? `pukul ${timeOf(end)}`
                          : end.toLocaleString("id-ID", {
                              weekday: "long",
                              day: "numeric",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                      }.`
                    : "Isi jadwal untuk melihat perkiraan selesai."}
                  {manual && (!editing || (autoMinutes > 0 && autoMinutes !== minutes)) && (
                    <button
                      type="button"
                      onClick={() => setManual(null)}
                      className="ml-1 font-medium text-primary hover:underline"
                    >
                      Pakai durasi layanan
                    </button>
                  )}
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="booking-staff">Staf (opsional)</Label>
                <Select id="booking-staff" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
                  <option value="">Belum ditugaskan</option>
                  {staff.map((user) => (
                    <option key={user.id} value={user.id}>
                      {conflictsOf(user.id).length > 0 ? `${user.name} — sudah ada jadwal` : user.name}
                    </option>
                  ))}
                </Select>
                {conflicts.length > 0 && (
                  <div
                    role="status"
                    className="flex gap-2 rounded-xl border border-warning/25 bg-warning/10 px-3 py-2 text-xs text-warning"
                  >
                    <AlertTriangle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-medium">{staffName} sudah dijadwalkan di waktu ini:</p>
                      <ul>
                        {conflicts.map((other) => {
                          const from = new Date(other.scheduled_at);
                          return (
                            <li key={other.id} className="truncate">
                              {from.toLocaleDateString("id-ID", { day: "numeric", month: "short" })} {timeOf(from)} ·{" "}
                              {other.customer?.name ?? "Tanpa pelanggan"}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="sticky bottom-0 flex flex-col gap-2 border-t border-border bg-card px-5 py-3">
            {error && (
              <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {lines.length > 0 && (
                <p className="mr-auto text-sm text-muted-foreground">
                  Perkiraan <span className="font-semibold tabular-nums text-foreground">{formatCurrency(estimate)}</span>
                </p>
              )}
              <Button type="button" variant="outline" onClick={requestClose}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? (
                  "Menyimpan..."
                ) : editing ? (
                  "Simpan perubahan"
                ) : (
                  <>
                    <Plus aria-hidden className="h-4 w-4" /> Simpan booking
                  </>
                )}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Di luar <form> & Modal di atas: formulir pelanggan baru tidak boleh bersarang. */}
      <CustomerPickerModal
        open={picking}
        onClose={() => setPicking(false)}
        selection={{
          selected: customer,
          onSelect: (c) => setCustomer(c ? { id: c.id, name: c.name ?? c.phone ?? "Pelanggan" } : null),
          createHint: "Langsung dipilih untuk booking ini.",
          clearLabel: "Kosongkan pelanggan",
        }}
      />
      <ConfirmDialog
        open={confirmDiscard}
        title={editing ? "Buang perubahan?" : "Buang booking ini?"}
        description="Isian yang belum disimpan akan hilang."
        confirmLabel="Buang"
        destructive
        onConfirm={onClose}
        onClose={() => setConfirmDiscard(false)}
      />
    </>
  );
}
