import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type booking_status } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { BookingItemDto, CreateBookingDto } from "./dto/create-booking.dto";
import { UpdateBookingDto } from "./dto/update-booking.dto";

const BOOKING_INCLUDE = {
  outlet: { select: { id: true, name: true } },
  customer: { select: { id: true, name: true, phone: true } },
  assignee: { select: { id: true, name: true } },
  items: { include: { item: { select: { id: true, name: true, base_price: true, duration_minutes: true, commission_type: true, commission_value: true, unit: { select: { symbol: true, allow_decimal: true } } } }, variant: { select: { id: true, name: true, price_adjustment: true } } } },
} satisfies Prisma.BookingInclude;

const DEFAULT_DURATION_MINUTES = 60;
/** Kelonggaran sebelum jadwal yang belum dimulai dianggap terlambat — sama dengan web. */
const LATE_AFTER_MINUTES = 15;

/** Masih perlu ditindaklanjuti: belum dibayar dan tidak batal. */
const ACTIONABLE = {
  transaction_id: null,
  status: { in: ["pending", "confirmed", "in_progress", "completed"] },
} satisfies Prisma.BookingWhereInput;

const CLOSED_STATUSES = ["cancelled", "no_show"] satisfies booking_status[];

/** Kebalikan ACTIONABLE: sudah dibayar, batal, atau tidak hadir. */
const HISTORY = {
  OR: [{ transaction_id: { not: null } }, { status: { in: CLOSED_STATUSES } }],
} satisfies Prisma.BookingWhereInput;

@Injectable()
export class BookingService {
  constructor(private readonly prisma: PrismaService) {}

  async list(businessId: string, outletId: string, from?: string, to?: string) {
    await this.assertOutlet(businessId, outletId);
    const where: Prisma.BookingWhereInput = {
      business_id: businessId,
      outlet_id: outletId,
      ...(from || to ? { scheduled_at: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lt: new Date(to) } : {}) } } : {}),
    };
    // Dua kueri supaya riwayat yang panjang tidak mendesak keluar jadwal yang
    // masih berjalan; masing-masing mengambil yang terbaru lebih dulu.
    const newest = (filter: Prisma.BookingWhereInput) =>
      this.prisma.booking.findMany({ where: { ...where, AND: filter }, include: BOOKING_INCLUDE, orderBy: { scheduled_at: "desc" }, take: 500 });
    const [actionable, history] = await Promise.all([newest(ACTIONABLE), newest(HISTORY)]);
    return [...actionable, ...history].sort((a, b) => a.scheduled_at.getTime() - b.scheduled_at.getTime());
  }

  /** Angka ringkas seluruh jadwal outlet — tidak terpengaruh filter periode di daftar. */
  async summary(businessId: string, outletId: string, dayStart: string, dayEnd: string) {
    await this.assertOutlet(businessId, outletId);
    const count = (filter: Prisma.BookingWhereInput) =>
      this.prisma.booking.count({ where: { business_id: businessId, outlet_id: outletId, ...filter } });
    const [today, pending, late, unpaid] = await Promise.all([
      count({ scheduled_at: { gte: new Date(dayStart), lt: new Date(dayEnd) }, status: { notIn: ["cancelled", "no_show"] } }),
      count({ status: "pending", transaction_id: null }),
      count({ status: { in: ["pending", "confirmed"] }, transaction_id: null, scheduled_at: { lt: new Date(Date.now() - LATE_AFTER_MINUTES * 60_000) } }),
      count({ status: "completed", transaction_id: null }),
    ]);
    return { today, pending, late, unpaid };
  }

  async getOne(businessId: string, id: string) {
    const booking = await this.prisma.booking.findFirst({ where: { id, business_id: businessId }, include: BOOKING_INCLUDE });
    if (!booking) throw new NotFoundException("Booking tidak ditemukan");
    return booking;
  }

  async create(businessId: string, actor: AuditActor, dto: CreateBookingDto) {
    const settings = await this.prisma.businessSetting.findUnique({ where: { business_id: businessId }, select: { enable_bookings: true } });
    if (!settings?.enable_bookings) throw new BadRequestException("Fitur booking belum diaktifkan untuk bisnis ini");
    await this.assertOutlet(businessId, dto.outlet_id);
    await this.assertCustomer(businessId, dto.customer_id);
    await this.assertStaff(businessId, dto.assigned_to);
    const catalogMinutes = await this.assertServiceItems(businessId, dto.items);

    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.create({
        data: {
          business_id: businessId,
          outlet_id: dto.outlet_id,
          customer_id: dto.customer_id,
          assigned_to: dto.assigned_to,
          booking_number: `BKG-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomUUID().slice(0, 8).toUpperCase()}`,
          scheduled_at: new Date(dto.scheduled_at),
          duration_minutes: dto.duration_minutes ?? (catalogMinutes || DEFAULT_DURATION_MINUTES),
          notes: dto.notes,
          items: { create: dto.items.map((line) => ({ item_id: line.item_id, variant_id: line.variant_id, quantity: new Prisma.Decimal(String(line.quantity ?? 1)) })) },
        },
      });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.CREATE_BOOKING, entityType: "booking", entityId: booking.id, newValue: { booking_number: booking.booking_number, status: "pending", outlet_id: booking.outlet_id, scheduled_at: booking.scheduled_at.toISOString() }, ip: actor.ip });
      return tx.booking.findFirstOrThrow({ where: { id: booking.id, business_id: businessId }, include: BOOKING_INCLUDE });
    });
  }

  async update(businessId: string, actor: AuditActor, id: string, dto: UpdateBookingDto) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; status: string; outlet_id: string; customer_id: string | null; assigned_to: string | null; scheduled_at: Date; duration_minutes: number; notes: string | null; transaction_id: string | null }>>`
        SELECT id, status, outlet_id, customer_id, assigned_to, scheduled_at, duration_minutes, notes, transaction_id FROM bookings WHERE id = ${id} AND business_id = ${businessId} FOR UPDATE
      `;
      const current = rows[0];
      if (!current) throw new NotFoundException("Booking tidak ditemukan");
      if (current.transaction_id) throw new ConflictException("Booking yang sudah ditautkan ke transaksi tidak dapat diubah");
      if ((CLOSED_STATUSES as string[]).includes(current.status)) throw new ConflictException("Booking yang batal atau tidak hadir tidak dapat diubah");
      if (dto.status && !this.allowedTransition(current.status, dto.status)) throw new ConflictException(`Status booking tidak dapat berubah dari ${current.status} ke ${dto.status}`);
      if (dto.customer_id) await this.assertCustomer(businessId, dto.customer_id);
      if (dto.assigned_to) await this.assertStaff(businessId, dto.assigned_to);
      const { items, ...fields } = dto;
      if (items) await this.assertServiceItems(businessId, items);
      const before = items ? await this.itemSnapshot(tx, id) : undefined;
      const updated = await tx.booking.update({ where: { id }, data: { ...fields, scheduled_at: fields.scheduled_at ? new Date(fields.scheduled_at) : undefined } });
      if (items) {
        // Baris layanan = isi pesanan yang belum dibayar (seperti keranjang), jadi diganti utuh;
        // isi lama tetap terlacak lewat audit log.
        await tx.bookingItem.deleteMany({ where: { booking_id: id } });
        await tx.bookingItem.createMany({ data: items.map((line) => ({ booking_id: id, item_id: line.item_id, variant_id: line.variant_id, quantity: new Prisma.Decimal(String(line.quantity ?? 1)) })) });
      }
      await writeAuditLog(tx, {
        businessId,
        userId: actor.userId,
        action: AUDIT_ACTIONS.UPDATE_BOOKING,
        entityType: "booking",
        entityId: id,
        oldValue: { ...this.auditSnapshot(current), ...(before ? { items: before } : {}) },
        newValue: { ...this.auditSnapshot(updated), ...(items ? { items: await this.itemSnapshot(tx, id) } : {}) },
        ip: actor.ip,
      });
      return tx.booking.findFirstOrThrow({ where: { id, business_id: businessId }, include: BOOKING_INCLUDE });
    });
  }

  private async itemSnapshot(tx: Prisma.TransactionClient, bookingId: string) {
    const rows = await tx.bookingItem.findMany({ where: { booking_id: bookingId }, select: { item_id: true, variant_id: true, quantity: true }, orderBy: { id: "asc" } });
    return rows.map((row) => ({ item_id: row.item_id, variant_id: row.variant_id, quantity: row.quantity.toString() }));
  }

  private auditSnapshot(b: { status: string; scheduled_at: Date; duration_minutes: number; assigned_to: string | null; customer_id: string | null; notes: string | null }) {
    return {
      status: b.status,
      scheduled_at: b.scheduled_at.toISOString(),
      duration_minutes: b.duration_minutes,
      assigned_to: b.assigned_to,
      customer_id: b.customer_id,
      notes: b.notes,
    };
  }

  private allowedTransition(from: string, to: string) {
    const transitions: Record<string, string[]> = {
      pending: ["confirmed", "cancelled", "no_show"],
      confirmed: ["in_progress", "cancelled", "no_show"],
      in_progress: ["completed", "cancelled"],
      completed: [],
      cancelled: [],
      no_show: [],
    };
    return transitions[from]?.includes(to) ?? false;
  }

  private async assertOutlet(businessId: string, outletId: string) {
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outletId, business_id: businessId, deleted_at: null, is_active: true } });
    if (!outlet) throw new NotFoundException("Outlet tidak ditemukan");
    return outlet;
  }

  private async assertCustomer(businessId: string, customerId?: string | null) {
    if (!customerId) return;
    const customer = await this.prisma.customer.findFirst({ where: { id: customerId, business_id: businessId, deleted_at: null } });
    if (!customer) throw new NotFoundException("Pelanggan tidak ditemukan");
  }

  private async assertStaff(businessId: string, userId?: string | null) {
    if (!userId) return;
    const user = await this.prisma.user.findFirst({ where: { id: userId, business_id: businessId, deleted_at: null, is_active: true } });
    if (!user) throw new NotFoundException("Karyawan tidak ditemukan");
  }

  /**
   * Pastikan semua baris layanan milik bisnis ini. Mengembalikan perkiraan durasi
   * dari katalog: dijumlahkan per baris, tidak dikalikan jumlah (3 kg cucian
   * bukan berarti tiga kali lebih lama).
   */
  private async assertServiceItems(businessId: string, lines: BookingItemDto[]) {
    const ids = [...new Set(lines.map((line) => line.item_id))];
    const items = await this.prisma.item.findMany({ where: { id: { in: ids }, business_id: businessId, deleted_at: null, is_active: true }, select: { id: true, item_type: true, pricing_type: true, duration_minutes: true } });
    if (items.length !== ids.length) throw new NotFoundException("Sebagian item booking tidak ditemukan");
    if (items.some((item) => item.item_type !== "service")) throw new BadRequestException("Booking hanya dapat berisi item jasa");
    for (const line of lines.filter((entry) => entry.variant_id)) {
      const variant = await this.prisma.itemVariant.findFirst({ where: { id: line.variant_id!, item_id: line.item_id, deleted_at: null, is_active: true }, select: { id: true } });
      if (!variant) throw new NotFoundException("Varian layanan tidak ditemukan");
    }
    const minutes = new Map(items.map((item) => [item.id, item.duration_minutes ?? 0]));
    return lines.reduce((sum, line) => sum + (minutes.get(line.item_id) ?? 0), 0);
  }
}
