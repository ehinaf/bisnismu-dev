import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { CreateCustomerDto } from "./dto/create-customer.dto";
import { UpdateCustomerDto } from "./dto/update-customer.dto";
import { CreateReceivablePaymentDto } from "./dto/create-receivable-payment.dto";
import { UpdateLoyaltyProgramDto } from "./dto/update-loyalty-program.dto";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";

@Injectable()
export class CustomerService {
  constructor(private readonly prisma: PrismaService) {}

  list(business_id: string) {
    return this.prisma.customer.findMany({
      where: { business_id, deleted_at: null },
      orderBy: { name: "asc" },
    });
  }

  async getOne(business_id: string, id: string) {
    const customer = await this.prisma.customer.findFirst({ where: { id, business_id, deleted_at: null } });
    if (!customer) throw new NotFoundException("Pelanggan tidak ditemukan");
    return customer;
  }

  /**
   * Kasir boleh mendaftarkan pelanggan baru saat transaksi, tapi batas kredit
   * (kasbon) adalah kontrol keuangan — hanya manajemen yang boleh mengisinya.
   */
  create(business_id: string, dto: CreateCustomerDto, options: { allowCreditLimit: boolean } = { allowCreditLimit: true }) {
    const { credit_limit, ...rest } = dto;
    const data = options.allowCreditLimit && credit_limit !== undefined ? { ...rest, credit_limit } : rest;
    return this.prisma.customer.create({ data: { ...data, business_id } });
  }

  async update(business_id: string, id: string, dto: UpdateCustomerDto) {
    await this.getOne(business_id, id);
    return this.prisma.customer.update({ where: { id }, data: dto });
  }

  async softDelete(business_id: string, id: string) {
    await this.getOne(business_id, id);
    return this.prisma.customer.update({ where: { id }, data: { deleted_at: new Date() } });
  }

  getLoyaltyProgram(businessId: string) {
    return this.prisma.loyaltyProgram.findUnique({ where: { business_id: businessId } });
  }

  async updateLoyaltyProgram(businessId: string, actor: AuditActor, dto: UpdateLoyaltyProgramDto) {
    return this.prisma.$transaction(async (tx) => {
      const previous = await tx.loyaltyProgram.findUnique({ where: { business_id: businessId } });
      const program = await tx.loyaltyProgram.upsert({
        where: { business_id: businessId },
        create: { business_id: businessId, ...dto, is_active: true },
        update: dto,
      });
      await writeAuditLog(tx, {
        businessId,
        userId: actor.userId,
        action: AUDIT_ACTIONS.UPDATE_LOYALTY_PROGRAM,
        entityType: "loyalty_program",
        entityId: businessId,
        oldValue: previous ? { points_per_amount: previous.points_per_amount.toString(), point_value: previous.point_value.toString(), min_redeem_points: previous.min_redeem_points, is_active: previous.is_active } : undefined,
        newValue: { points_per_amount: program.points_per_amount.toString(), point_value: program.point_value.toString(), min_redeem_points: program.min_redeem_points, is_active: program.is_active },
        ip: actor.ip,
      });
      return program;
    });
  }

  async loyaltyHistory(businessId: string, customerId: string) {
    await this.getOne(businessId, customerId);
    return this.prisma.loyaltyPointEntry.findMany({
      where: { customer_id: customerId, customer: { business_id: businessId } },
      include: { transaction: { select: { id: true, transaction_number: true, status: true } } },
      orderBy: { created_at: "desc" },
      take: 200,
    });
  }

  async getReceivables(business_id: string, customerId: string) {
    await this.getOne(business_id, customerId);
    return this.prisma.customerReceivable.findMany({
      where: { customer_id: customerId, business_id },
      include: { payments: { orderBy: { paid_at: "asc" } } },
      orderBy: { created_at: "desc" },
    });
  }

  async addReceivablePayment(
    business_id: string,
    customerId: string,
    receivableId: string,
    userId: string,
    dto: CreateReceivablePaymentDto,
  ) {
    await this.getOne(business_id, customerId);

    return this.prisma.$transaction(async (tx) => {
      // Kunci baris piutang sampai commit: dua cicilan bersamaan tidak boleh
      // sama-sama lolos cek "≤ sisa piutang" (hasilnya piutang lebih bayar).
      await tx.$queryRaw`
        SELECT id FROM customer_receivables
        WHERE id = ${receivableId} AND customer_id = ${customerId} AND business_id = ${business_id}
        FOR NO KEY UPDATE
      `;
      const receivable = await tx.customerReceivable.findFirst({
        where: { id: receivableId, customer_id: customerId, business_id },
      });
      if (!receivable) throw new NotFoundException("Piutang tidak ditemukan");
      if (receivable.status === "paid" || receivable.status === "written_off") {
        throw new BadRequestException("Piutang ini sudah lunas/ditutup");
      }

      const remaining = new Prisma.Decimal(receivable.amount).minus(receivable.amount_paid);
      const paymentAmount = new Prisma.Decimal(dto.amount);
      if (paymentAmount.greaterThan(remaining)) {
        throw new BadRequestException(
          `Jumlah cicilan (${paymentAmount.toFixed(2)}) melebihi sisa piutang (${remaining.toFixed(2)})`,
        );
      }

      const payment = await tx.receivablePayment.create({
        data: {
          receivable_id: receivableId,
          amount: paymentAmount,
          payment_method: dto.payment_method ?? "cash",
          received_by: userId,
          notes: dto.notes,
        },
      });

      const newAmountPaid = new Prisma.Decimal(receivable.amount_paid).plus(paymentAmount);
      const newStatus = newAmountPaid.greaterThanOrEqualTo(receivable.amount) ? "paid" : "partially_paid";

      await tx.customerReceivable.update({
        where: { id: receivableId },
        data: { amount_paid: newAmountPaid, status: newStatus },
      });

      return payment;
    });
  }
}
