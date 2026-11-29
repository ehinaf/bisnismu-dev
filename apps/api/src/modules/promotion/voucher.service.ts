import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type Voucher } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { CreateVoucherDto } from "./dto/create-voucher.dto";
import { UpdateVoucherDto } from "./dto/update-voucher.dto";
import { assertPromoValue, assertPromoWindow, businessTimeZone, parsePromoDate } from "./promotion.rules";

const snapshot = (v: Voucher) => ({
  code: v.code,
  discount_type: v.discount_type,
  value: v.value.toString(),
  min_purchase: v.min_purchase.toString(),
  max_discount: v.max_discount?.toString() ?? null,
  usage_limit: v.usage_limit,
  per_customer_limit: v.per_customer_limit,
  start_date: v.start_date?.toISOString() ?? null,
  end_date: v.end_date?.toISOString() ?? null,
  is_active: v.is_active,
});

/** null = kosongkan, undefined = tidak diubah. */
const optionalMoney = (value: number | null | undefined) =>
  value === undefined || value === null ? value : new Prisma.Decimal(String(value));

@Injectable()
export class VoucherService {
  constructor(private readonly prisma: PrismaService) {}

  list(business_id: string) {
    return this.prisma.voucher.findMany({ where: { business_id }, orderBy: { code: "asc" } });
  }

  async getOne(business_id: string, id: string) {
    const voucher = await this.prisma.voucher.findFirst({ where: { id, business_id } });
    if (!voucher) throw new NotFoundException("Voucher tidak ditemukan");
    return voucher;
  }

  async create(business_id: string, dto: CreateVoucherDto, actor: AuditActor) {
    const code = dto.code.trim().toUpperCase();
    const duplicate = () => new ConflictException(`Kode voucher "${code}" sudah dipakai`);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.voucher.findUnique({ where: { business_id_code: { business_id, code } } });
        if (existing) throw duplicate();

        const timeZone = await businessTimeZone(tx, business_id);
        const start = parsePromoDate(dto.start_date, timeZone, "start");
        const end = parsePromoDate(dto.end_date, timeZone, "end");
        assertPromoWindow(start, end);
        assertPromoValue(dto.discount_type, dto.value);

        const voucher = await tx.voucher.create({
          data: {
            business_id,
            code,
            discount_type: dto.discount_type,
            value: new Prisma.Decimal(String(dto.value)),
            min_purchase: optionalMoney(dto.min_purchase) ?? undefined,
            // Batas potongan hanya berarti untuk diskon persen.
            max_discount: dto.discount_type === "percentage" ? optionalMoney(dto.max_discount) : null,
            usage_limit: dto.usage_limit,
            per_customer_limit: dto.per_customer_limit ?? undefined,
            start_date: start,
            end_date: end,
            is_active: dto.is_active ?? undefined,
          },
        });
        await writeAuditLog(tx, {
          businessId: business_id,
          userId: actor.userId,
          action: AUDIT_ACTIONS.CREATE_VOUCHER,
          entityType: "voucher",
          entityId: voucher.id,
          newValue: snapshot(voucher),
          ip: actor.ip,
        });
        return voucher;
      });
    } catch (err) {
      // Dua permintaan bersamaan dengan kode sama: yang kalah kena unique constraint.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw duplicate();
      throw err;
    }
  }

  update(business_id: string, id: string, dto: UpdateVoucherDto, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.voucher.findFirst({ where: { id, business_id } });
      if (!before) throw new NotFoundException("Voucher tidak ditemukan");

      let start: Date | null | undefined;
      let end: Date | null | undefined;
      if (dto.start_date !== undefined || dto.end_date !== undefined) {
        const timeZone = await businessTimeZone(tx, business_id);
        start = parsePromoDate(dto.start_date, timeZone, "start");
        end = parsePromoDate(dto.end_date, timeZone, "end");
        assertPromoWindow(start === undefined ? before.start_date : start, end === undefined ? before.end_date : end);
      }
      const type = dto.discount_type ?? before.discount_type;
      if (dto.discount_type != null || dto.value != null) assertPromoValue(type, dto.value ?? before.value);

      const voucher = await tx.voucher.update({
        where: { id },
        data: {
          discount_type: dto.discount_type ?? undefined,
          value: optionalMoney(dto.value) ?? undefined,
          min_purchase: optionalMoney(dto.min_purchase) ?? undefined,
          max_discount: type === "percentage" ? optionalMoney(dto.max_discount) : null,
          usage_limit: dto.usage_limit,
          per_customer_limit: dto.per_customer_limit ?? undefined,
          start_date: start,
          end_date: end,
          is_active: dto.is_active ?? undefined,
        },
      });
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.UPDATE_VOUCHER,
        entityType: "voucher",
        entityId: id,
        oldValue: snapshot(before),
        newValue: snapshot(voucher),
        ip: actor.ip,
      });
      return voucher;
    });
  }

  // Tidak ada delete: `vouchers` tidak punya kolom deleted_at di skema, dan riwayat
  // redemption mereferensikan voucher_id — nonaktifkan via is_active=false alih-alih hapus.
}
