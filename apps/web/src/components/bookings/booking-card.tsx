"use client";

import { Clock, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import { BOOKING_STATUS, bookingEstimate, bookingServices, isPayable } from "@/lib/bookings";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Booking, BookingStatus } from "@/lib/types";

const timeOf = (date: Date) => date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

function durationLabel(minutes: number) {
  if (minutes >= 1440) return `${Math.round((minutes / 1440) * 10) / 10} hari`.replace(".", ",");
  if (minutes >= 60) return `${Math.floor(minutes / 60)} jam${minutes % 60 ? ` ${minutes % 60} menit` : ""}`;
  return `${minutes} menit`;
}

// Langkah berikutnya tiap status — sama dengan transisi yang diizinkan server.
const NEXT: Partial<Record<BookingStatus, { status: BookingStatus; label: string }>> = {
  pending: { status: "confirmed", label: "Konfirmasi" },
  confirmed: { status: "in_progress", label: "Mulai layanan" },
  in_progress: { status: "completed", label: "Tandai selesai" },
};

export function BookingCard({
  booking,
  busy,
  onStatus,
  onCancel,
  onPay,
}: {
  booking: Booking;
  busy: boolean;
  onStatus: (status: BookingStatus) => void;
  onCancel: () => void;
  onPay: () => void;
}) {
  const start = new Date(booking.scheduled_at);
  const end = new Date(start.getTime() + booking.duration_minutes * 60_000);
  // Layanan lintas hari (mis. laundry 3 hari): tanggal selesai lebih berguna dari jamnya.
  const sameDay = start.toDateString() === end.toDateString();
  const endLabel = sameDay ? timeOf(end) : end.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  const status = BOOKING_STATUS[booking.status];
  // Setelah dibayar, status tidak diubah lagi dari sini.
  const next = booking.transaction_id ? undefined : NEXT[booking.status];
  const open = !booking.transaction_id && !!NEXT[booking.status];
  const payable = isPayable(booking);
  const closed = booking.status === "cancelled" || booking.status === "no_show";
  const menu: RowMenuItem[] = open
    ? [
        ...(booking.status === "pending" || booking.status === "confirmed"
          ? [{ label: "Tandai tidak hadir", onSelect: () => onStatus("no_show") }]
          : []),
        { label: "Batalkan booking", onSelect: onCancel, destructive: true },
      ]
    : [];

  return (
    <article className={cn("flex h-full flex-col rounded-2xl border border-border bg-card", closed && "opacity-70")}>
      <div className="flex items-start gap-2 p-4 pb-3">
        <div className="min-w-0 flex-1">
          <p className="text-xl font-semibold tracking-tight tabular-nums">
            {timeOf(start)}
            <span className="text-sm font-normal text-muted-foreground">
              {" "}
              {sameDay ? "–" : "→"} {endLabel}
            </span>
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <Clock aria-hidden className="h-3 w-3 shrink-0" /> {durationLabel(booking.duration_minutes)}
          </p>
          <p className="truncate text-xs text-muted-foreground">{booking.booking_number}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge variant={status.variant}>
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
            {status.label}
          </Badge>
          {booking.transaction_id && <Badge variant="success">Dibayar</Badge>}
        </div>
        {menu.length > 0 && <RowMenu label={`Aksi booking ${booking.booking_number}`} items={menu} />}
      </div>

      <div className="flex-1 px-4 pb-3">
        <p className="truncate text-sm font-medium">{booking.customer?.name ?? "Tanpa pelanggan"}</p>
        <p className="line-clamp-2 text-sm text-muted-foreground">{bookingServices(booking)}</p>
        <div className="mt-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span className="flex min-w-0 items-center gap-1">
            <UserRound aria-hidden className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{booking.assignee?.name ?? "Belum ditugaskan"}</span>
          </span>
          <span className="shrink-0 font-semibold tabular-nums text-foreground">
            {formatCurrency(bookingEstimate(booking))}
          </span>
        </div>
      </div>

      {(next || payable) && (
        <div className="flex gap-2 border-t border-border p-3">
          {next && (
            <Button
              size="sm"
              variant={payable ? "outline" : "default"}
              className="flex-1 rounded-lg"
              disabled={busy}
              onClick={() => onStatus(next.status)}
            >
              {next.label}
            </Button>
          )}
          {payable && (
            <Button size="sm" className="flex-1 rounded-lg" disabled={busy} onClick={onPay}>
              Bayar di kasir
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
