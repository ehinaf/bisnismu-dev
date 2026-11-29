import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { CreateBookingDto } from "./dto/create-booking.dto";
import { UpdateBookingDto } from "./dto/update-booking.dto";

const BOOKING_INCLUDE = {
  outlet: { select: { id: true, name: true } },
  customer: { select: { id: true, name: true, phone: true } },
  assignee: { select: { id: true, name: true } },
  items: { include: { item: { select: { id: true, name: true, base_price: true, duration_minutes: true, commission_type: true, commission_value: true } }, variant: { select: { id: true, name: true, price_adjustment: true } } } },
} satisfies Prisma.BookingInclude;

@Injectable()
export class BookingService {
  constructor(private readonly prisma: PrismaService) {}

  async list(businessId: string, outletId: string, from?: string, to?: string) {
    await this.assertOutlet(businessId, outletId);
    return this.prisma.booking.findMany({
      where: { business_id: businessId, outlet_id: outletId, ...(from || to ? { scheduled_at: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lt: new Date(to) } : {}) } } : {}) },
      include: BOOKING_INCLUDE,
      orderBy: { scheduled_at: "asc" },
      take: 500,
    });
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
    await this.assertServiceItems(businessId, dto.items);

    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.create({
        data: {
          business_id: businessId,
          outlet_id: dto.outlet_id,
          customer_id: dto.customer_id,
          assigned_to: dto.assigned_to,
          booking_number: `BKG-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomUUID().slice(0, 8).toUpperCase()}`,
          scheduled_at: new Date(dto.scheduled_at),
          duration_minutes: dto.duration_minutes ?? 60,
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
      const rows = await tx.$queryRaw<Array<{ id: string; status: string; outlet_id: string; customer_id: string | null; assigned_to: string | null; scheduled_at: Date; transaction_id: string | null }>>`
        SELECT id, status, outlet_id, customer_id, assigned_to, scheduled_at, transaction_id FROM bookings WHERE id = ${id} AND business_id = ${businessId} FOR UPDATE
      `;
      const current = rows[0];
      if (!current) throw new NotFoundException("Booking tidak ditemukan");
      if (current.transaction_id) throw new ConflictException("Booking yang sudah ditautkan ke transaksi tidak dapat diubah");
      if (dto.status && !this.allowedTransition(current.status, dto.status)) throw new ConflictException(`Status booking tidak dapat berubah dari ${current.status} ke ${dto.status}`);
      if (dto.customer_id) await this.assertCustomer(businessId, dto.customer_id);
      if (dto.assigned_to) await this.assertStaff(businessId, dto.assigned_to);
      const updated = await tx.booking.update({ where: { id }, data: { ...dto, scheduled_at: dto.scheduled_at ? new Date(dto.scheduled_at) : undefined } });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.UPDATE_BOOKING, entityType: "booking", entityId: id, oldValue: { status: current.status, scheduled_at: current.scheduled_at.toISOString() }, newValue: { status: updated.status, scheduled_at: updated.scheduled_at.toISOString() }, ip: actor.ip });
      return tx.booking.findFirstOrThrow({ where: { id, business_id: businessId }, include: BOOKING_INCLUDE });
    });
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

  private async assertServiceItems(businessId: string, lines: CreateBookingDto["items"]) {
    const ids = [...new Set(lines.map((line) => line.item_id))];
    const items = await this.prisma.item.findMany({ where: { id: { in: ids }, business_id: businessId, deleted_at: null, is_active: true }, select: { id: true, item_type: true, pricing_type: true } });
    if (items.length !== ids.length) throw new NotFoundException("Sebagian item booking tidak ditemukan");
    if (items.some((item) => item.item_type !== "service")) throw new BadRequestException("Booking hanya dapat berisi item jasa");
    for (const line of lines.filter((entry) => entry.variant_id)) {
      const variant = await this.prisma.itemVariant.findFirst({ where: { id: line.variant_id!, item_id: line.item_id, deleted_at: null, is_active: true }, select: { id: true } });
      if (!variant) throw new NotFoundException("Varian layanan tidak ditemukan");
    }
  }
}
