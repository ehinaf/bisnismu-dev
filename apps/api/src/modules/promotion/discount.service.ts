import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type Discount } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { CreateDiscountDto } from "./dto/create-discount.dto";
import { UpdateDiscountDto } from "./dto/update-discount.dto";
import {
  assertPromoValue,
  assertPromoWindow,
  businessTimeZone,
  normalizeDiscountConditions,
  parsePromoDate,
} from "./promotion.rules";

const snapshot = (d: Discount) => ({
  name: d.name,
  discount_type: d.discount_type,
  value: d.value.toString(),
  scope: d.scope,
  conditions: d.conditions as Prisma.InputJsonValue,
  start_date: d.start_date?.toISOString() ?? null,
  end_date: d.end_date?.toISOString() ?? null,
  is_active: d.is_active,
});

@Injectable()
export class DiscountService {
  constructor(private readonly prisma: PrismaService) {}

  // Urutan sama dengan urutan penumpukan di mesin penjualan.
  list(business_id: string) {
    return this.prisma.discount.findMany({
      where: { business_id, deleted_at: null },
      orderBy: [{ created_at: "asc" }, { id: "asc" }],
    });
  }

  async getOne(business_id: string, id: string) {
    const discount = await this.prisma.discount.findFirst({ where: { id, business_id, deleted_at: null } });
    if (!discount) throw new NotFoundException("Diskon tidak ditemukan");
    return discount;
  }

  // Diskon mengubah total transaksi berikutnya — setiap perubahan dicatat di audit.
  create(business_id: string, dto: CreateDiscountDto, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      const timeZone = await businessTimeZone(tx, business_id);
      const start = parsePromoDate(dto.start_date, timeZone, "start");
      const end = parsePromoDate(dto.end_date, timeZone, "end");
      assertPromoWindow(start, end);
      assertPromoValue(dto.discount_type, dto.value);
      const scope = dto.scope ?? "all_items";
      const discount = await tx.discount.create({
        data: {
          business_id,
          name: dto.name,
          discount_type: dto.discount_type,
          value: new Prisma.Decimal(String(dto.value)),
          scope,
          conditions: await normalizeDiscountConditions(tx, business_id, scope, dto.conditions ?? {}),
          start_date: start,
          end_date: end,
          is_active: dto.is_active ?? undefined,
        },
      });
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.CREATE_DISCOUNT,
        entityType: "discount",
        entityId: discount.id,
        newValue: snapshot(discount),
        ip: actor.ip,
      });
      return discount;
    });
  }

  // Hanya bagian yang dikirim yang divalidasi, supaya menonaktifkan promo selalu bisa.
  update(business_id: string, id: string, dto: UpdateDiscountDto, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.discount.findFirst({ where: { id, business_id, deleted_at: null } });
      if (!before) throw new NotFoundException("Diskon tidak ditemukan");

      let start: Date | null | undefined;
      let end: Date | null | undefined;
      if (dto.start_date !== undefined || dto.end_date !== undefined) {
        const timeZone = await businessTimeZone(tx, business_id);
        start = parsePromoDate(dto.start_date, timeZone, "start");
        end = parsePromoDate(dto.end_date, timeZone, "end");
        assertPromoWindow(start === undefined ? before.start_date : start, end === undefined ? before.end_date : end);
      }
      if (dto.discount_type != null || dto.value != null) {
        assertPromoValue(dto.discount_type ?? before.discount_type, dto.value ?? before.value);
      }
      const conditions =
        dto.scope != null || dto.conditions != null
          ? await normalizeDiscountConditions(
              tx,
              business_id,
              dto.scope ?? before.scope,
              dto.conditions ?? (before.conditions as Record<string, unknown>),
            )
          : undefined;

      const discount = await tx.discount.update({
        where: { id },
        data: {
          name: dto.name ?? undefined,
          discount_type: dto.discount_type ?? undefined,
          value: dto.value == null ? undefined : new Prisma.Decimal(String(dto.value)),
          scope: dto.scope ?? undefined,
          conditions,
          start_date: start,
          end_date: end,
          is_active: dto.is_active ?? undefined,
        },
      });
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.UPDATE_DISCOUNT,
        entityType: "discount",
        entityId: id,
        oldValue: snapshot(before),
        newValue: snapshot(discount),
        ip: actor.ip,
      });
      return discount;
    });
  }

  softDelete(business_id: string, id: string, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.discount.findFirst({ where: { id, business_id, deleted_at: null } });
      if (!before) throw new NotFoundException("Diskon tidak ditemukan");
      const discount = await tx.discount.update({ where: { id }, data: { deleted_at: new Date() } });
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.DELETE_DISCOUNT,
        entityType: "discount",
        entityId: id,
        oldValue: snapshot(before),
        ip: actor.ip,
      });
      return discount;
    });
  }
}
