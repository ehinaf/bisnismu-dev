"use client";

import Link from "next/link";
import { Clock, MessageCircle, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import { Tooltip } from "@/components/ui/tooltip";
import {
  BOOKING_STATUS,
  bookingEnd,
  bookingEstimate,
  bookingServices,
  confirmationMessage,
  durationLabel,
  isClosed,
  isEditable,
  isLate,
  isPayable,
  timeOf,
} from "@/lib/bookings";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toWhatsAppNumber, whatsAppLink } from "@/lib/whatsapp";
import type { Booking, BookingStatus } from "@/lib/types";

// Langkah berikutnya tiap status — sama dengan transisi yang diizinkan server.
const NEXT: Partial<Record<BookingStatus, { status: BookingStatus; label: string }>> = {
  pending: { status: "confirmed", label: "Konfirmasi" },
  confirmed: { status: "in_progress", label: "Mulai layanan" },
  in_progress: { status: "completed", label: "Tandai selesai" },
};

export function BookingCard({
  booking,
  outletName,
  canManage,
  busy,
  onStatus,
  onEdit,
  onCancel,
  onPay,
}: {
  booking: Booking;
  outletName: string;
  /** false (kasir): hanya melihat, menghubungi pelanggan, dan membayar. */
  canManage: boolean;
  busy: boolean;
  onStatus: (status: BookingStatus) => void;
  onEdit: () => void;
  onCancel: () => void;
  onPay: () => void;
}) {
  const start = new Date(booking.scheduled_at);
  const end = bookingEnd(start, booking.duration_minutes);
  // Layanan lintas hari (mis. laundry 3 hari): tanggal selesai lebih berguna dari jamnya.
  const sameDay = start.toDateString() === end.toDateString();
  const endLabel = sameDay ? timeOf(end) : end.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  const status = BOOKING_STATUS[booking.status];
  const editable = canManage && isEditable(booking);
  const next = editable ? NEXT[booking.status] : undefined;
  const payable = isPayable(booking);
  const closed = isClosed(booking);
  const phone = booking.customer?.phone;
  const canMessage = !booking.transaction_id && !closed && toWhatsAppNumber(phone) !== null;
  const menu: RowMenuItem[] = editable
    ? [
        { label: "Ubah / jadwal ulang", onSelect: onEdit },
        ...(booking.status === "pending" || booking.status === "confirmed"
          ? [{ label: "Tandai tidak hadir", onSelect: () => onStatus("no_show") }]
          : []),
        { label: "Batalkan booking", onSelect: onCancel, destructive: true },
      ]
    : [];

  return (
    <article
      aria-label={`Booking ${booking.booking_number}`}
      className={cn("flex h-full flex-col rounded-2xl border border-border bg-card", closed && "opacity-70")}
    >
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
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge variant={status.variant}>
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
            {status.label}
          </Badge>
          {isLate(booking) && <Badge variant="danger">Terlambat</Badge>}
          {booking.transaction_id && <Badge variant="success">Dibayar</Badge>}
        </div>
        {menu.length > 0 && <RowMenu label={`Aksi booking ${booking.booking_number}`} items={menu} />}
      </div>

      <div className="flex flex-1 flex-col px-4 pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{booking.customer?.name ?? "Tanpa pelanggan"}</p>
            {phone && <p className="truncate text-xs text-muted-foreground tabular-nums">{phone}</p>}
          </div>
          {canMessage && (
            <Tooltip content="Kirim konfirmasi lewat WhatsApp">
              <a
                href={whatsAppLink(confirmationMessage(booking, outletName), phone)}
                target="_blank"
                rel="noreferrer"
                aria-label={`Kirim konfirmasi WhatsApp ke ${booking.customer?.name ?? phone}`}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-success transition-colors hover:bg-success/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MessageCircle className="h-4 w-4" />
              </a>
            </Tooltip>
          )}
        </div>
        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{bookingServices(booking)}</p>
        {booking.notes && (
          <p className="mt-2 line-clamp-3 whitespace-pre-line break-words rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs">
            <span className="sr-only">Catatan: </span>
            {booking.notes}
          </p>
        )}
        <div className="mt-auto flex items-center justify-between gap-3 pt-2 text-xs text-muted-foreground">
          <span className="flex min-w-0 items-center gap-1">
            <UserRound aria-hidden className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{booking.assignee?.name ?? "Belum ditugaskan"}</span>
          </span>
          <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
            {formatCurrency(bookingEstimate(booking))}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 text-[11px] text-muted-foreground">
          <span className="break-all tabular-nums">{booking.booking_number}</span>
          {booking.transaction_id && (
            <Link href={`/receipt/${booking.transaction_id}`} className="font-medium text-primary hover:underline">
              Lihat struk
            </Link>
          )}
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
