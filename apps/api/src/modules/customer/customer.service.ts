import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { CashdrawerService } from "../cashdrawer/cashdrawer.service";
import { CancelReceivablePaymentDto } from "./dto/cancel-receivable-payment.dto";
import { CreateCustomerDto } from "./dto/create-customer.dto";
import { UpdateCustomerDto } from "./dto/update-customer.dto";
import { CreateReceivablePaymentDto } from "./dto/create-receivable-payment.dto";
import { UpdateLoyaltyProgramDto } from "./dto/update-loyalty-program.dto";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { dateOnly, resolveTimeZone, zonedParts } from "../../common/utils/business-time";
import { COUNTED_STATUSES } from "../../common/utils/transaction-status";

const OPEN_RECEIVABLE: Prisma.Enumreceivable_statusFilter<"CustomerReceivable"> = { in: ["outstanding", "partially_paid"] };

interface ReceivableSummary {
  outstanding: Prisma.Decimal;
  overdue: Prisma.Decimal;
  oldestAt: Date | null;
  nextDueDate: Date | null;
}

const earlier = (a: Date | null, b: Date) => (a && a <= b ? a : b);

/** Kolom `@db.Date`: Prisma menolak string "YYYY-MM-DD", null = kosongkan. */
function withBirthdayDate<T extends { birthday?: string | null }>({ birthday, ...rest }: T) {
  if (birthday === undefined) return rest;
  return { ...rest, birthday: birthday === null ? null : dateOnly(birthday.slice(0, 10)) };
}

@Injectable()
export class CustomerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cashdrawer: CashdrawerService,
  ) {}

  /** Daftar pelanggan beserta ringkasan kasbon & kunjungan terakhirnya. */
  async list(business_id: string) {
    const [customers, receivables, visits] = await Promise.all([
      this.prisma.customer.findMany({
        where: { business_id, deleted_at: null },
        orderBy: { name: "asc" },
      }),
      this.receivableSummaries(business_id),
      this.prisma.transaction.groupBy({
        by: ["customer_id"],
        where: { business_id, customer_id: { not: null }, transaction_type: "sale", status: { in: COUNTED_STATUSES } },
        _max: { completed_at: true },
      }),
    ]);
    const lastVisit = new Map(visits.map((v) => [v.customer_id, v._max.completed_at]));

    return customers.map((customer) => {
      const summary = receivables.get(customer.id);
      return {
        ...customer,
        receivable_outstanding: summary?.outstanding ?? new Prisma.Decimal(0),
        receivable_overdue: summary?.overdue ?? new Prisma.Decimal(0),
        receivable_oldest_at: summary?.oldestAt ?? null,
        receivable_next_due_date: summary?.nextDueDate ?? null,
        last_visit_at: lastVisit.get(customer.id) ?? null,
      };
    });
  }

  /** Sisa kasbon per pelanggan; "lewat tempo" mengikuti tanggal di zona waktu usaha. */
  private async receivableSummaries(business_id: string) {
    const [business, rows] = await Promise.all([
      this.prisma.business.findUnique({ where: { id: business_id }, select: { timezone: true } }),
      this.prisma.customerReceivable.findMany({
        where: { business_id, status: OPEN_RECEIVABLE },
        select: { customer_id: true, amount: true, amount_paid: true, due_date: true, created_at: true },
      }),
    ]);
    const today = dateOnly(zonedParts(new Date(), resolveTimeZone(business?.timezone)).date);

    const summaries = new Map<string, ReceivableSummary>();
    for (const row of rows) {
      const remaining = new Prisma.Decimal(row.amount).minus(row.amount_paid);
      if (!remaining.greaterThan(0)) continue;
      const summary = summaries.get(row.customer_id) ?? {
        outstanding: new Prisma.Decimal(0),
        overdue: new Prisma.Decimal(0),
        oldestAt: null,
        nextDueDate: null,
      };
      summary.outstanding = summary.outstanding.plus(remaining);
      if (row.due_date && row.due_date < today) summary.overdue = summary.overdue.plus(remaining);
      summary.oldestAt = earlier(summary.oldestAt, row.created_at);
      if (row.due_date) summary.nextDueDate = earlier(summary.nextDueDate, row.due_date);
      summaries.set(row.customer_id, summary);
    }
    return summaries;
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
    return this.prisma.customer.create({ data: { ...withBirthdayDate(data), business_id } });
  }

  async update(business_id: string, id: string, dto: UpdateCustomerDto) {
    await this.getOne(business_id, id);
    return this.prisma.customer.update({ where: { id }, data: withBirthdayDate(dto) });
  }

  /** Pelanggan yang masih berutang tidak boleh dihapus — piutangnya jadi tidak bisa ditagih lagi. */
  async softDelete(business_id: string, id: string) {
    await this.getOne(business_id, id);
    return this.prisma.$transaction(async (tx) => {
      // Kunci yang sama dengan pembuatan kasbon di penjualan, supaya kasbon baru
      // tidak lolos di antara cek sisa dan penghapusan.
      await tx.$queryRaw`SELECT id FROM customers WHERE id = ${id} AND business_id = ${business_id} FOR NO KEY UPDATE`;
      const { _sum } = await tx.customerReceivable.aggregate({
        where: { business_id, customer_id: id, status: OPEN_RECEIVABLE },
        _sum: { amount: true, amount_paid: true },
      });
      const outstanding = new Prisma.Decimal(_sum.amount ?? 0).minus(_sum.amount_paid ?? 0);
      if (outstanding.greaterThan(0)) {
        throw new ConflictException(
          `Pelanggan masih punya kasbon Rp${outstanding.toFixed(0)} — lunasi dulu sebelum menghapus`,
        );
      }
      return tx.customer.update({ where: { id }, data: { deleted_at: new Date() } });
    });
  }

  /** Riwayat belanja (penjualan, refund, dan yang dibatalkan) — terbaru dulu. */
  async purchaseHistory(business_id: string, customerId: string) {
    await this.getOne(business_id, customerId);
    return this.prisma.transaction.findMany({
      where: { business_id, customer_id: customerId, status: { in: [...COUNTED_STATUSES, "void"] } },
      select: {
        id: true,
        transaction_number: true,
        transaction_type: true,
        status: true,
        total: true,
        created_at: true,
        completed_at: true,
        outlet: { select: { name: true } },
        items: { select: { id: true, item_name_snapshot: true, variant_name_snapshot: true, quantity: true } },
        payments: { select: { channel_name_snapshot: true, is_receivable: true } },
      },
      orderBy: { created_at: "desc" },
      take: 100,
    });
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
    if (dto.paid_to_drawer && (dto.payment_method ?? "cash") !== "cash") {
      throw new BadRequestException("Hanya cicilan tunai yang bisa masuk laci");
    }
    if (dto.paid_to_drawer && !dto.outlet_id) throw new BadRequestException("Pilih outlet yang menerima uangnya");
    const customer = await this.getOne(business_id, customerId);

    return this.prisma.$transaction((tx) =>
      this.applyReceivablePayment(tx, {
        business_id,
        customerId,
        customerName: customer.name,
        receivableId,
        userId,
        amount: new Prisma.Decimal(dto.amount),
        payment_method: dto.payment_method,
        notes: dto.notes,
        paid_to_drawer: dto.paid_to_drawer,
        outlet_id: dto.outlet_id,
      }),
    );
  }

  /**
   * Catat satu pembayaran piutang di dalam transaksi DB pemanggil (dipakai juga
   * oleh pembayaran faktur yang membagi uangnya ke beberapa piutang). Pemanggil
   * sudah memvalidasi aturan laci (tunai saja, outlet wajib).
   */
  async applyReceivablePayment(
    tx: Prisma.TransactionClient,
    args: {
      business_id: string;
      customerId: string;
      customerName: string | null;
      receivableId: string;
      userId: string;
      amount: Prisma.Decimal;
      payment_method?: string;
      notes?: string;
      paid_to_drawer?: boolean;
      outlet_id?: string;
    },
  ) {
    const { business_id, customerId, receivableId, userId } = args;
    // Kunci baris piutang sampai commit: dua cicilan bersamaan tidak boleh
    // sama-sama lolos cek "≤ sisa piutang" (hasilnya piutang lebih bayar).
    await tx.$queryRaw`
      SELECT id FROM customer_receivables
      WHERE id = ${receivableId} AND customer_id = ${customerId} AND business_id = ${business_id}
      FOR NO KEY UPDATE
    `;
    const receivable = await tx.customerReceivable.findFirst({
      where: { id: receivableId, customer_id: customerId, business_id },
      include: { transaction: { select: { transaction_number: true } } },
    });
    if (!receivable) throw new NotFoundException("Piutang tidak ditemukan");
    if (receivable.status === "paid" || receivable.status === "written_off") {
      throw new BadRequestException("Piutang ini sudah lunas/ditutup");
    }

    const remaining = new Prisma.Decimal(receivable.amount).minus(receivable.amount_paid);
    const paymentAmount = args.amount;
    if (paymentAmount.greaterThan(remaining)) {
      throw new BadRequestException(
        `Jumlah cicilan (${paymentAmount.toFixed(2)}) melebihi sisa piutang (${remaining.toFixed(2)})`,
      );
    }

    const payment = await tx.receivablePayment.create({
      data: {
        receivable_id: receivableId,
        amount: paymentAmount,
        payment_method: args.payment_method ?? "cash",
        received_by: userId,
        notes: args.notes,
        paid_to_drawer: !!args.paid_to_drawer,
      },
    });

    const newAmountPaid = new Prisma.Decimal(receivable.amount_paid).plus(paymentAmount);
    const newStatus = newAmountPaid.greaterThanOrEqualTo(receivable.amount) ? "paid" : "partially_paid";

    await tx.customerReceivable.update({
      where: { id: receivableId },
      data: { amount_paid: newAmountPaid, status: newStatus },
    });

    if (args.paid_to_drawer && args.outlet_id) {
      await this.cashdrawer.receiveInstallment(tx, {
        business_id,
        userId,
        outlet_id: args.outlet_id,
        amount: paymentAmount,
        receivable_payment_id: payment.id,
        label: this.installmentLabel(args.customerName, receivable.transaction?.transaction_number),
      });
    }

    return payment;
  }

  /**
   * Batalkan cicilan yang salah catat: piutang terbuka lagi, kas laci dikembalikan
   * bila shift-nya masih buka. Barisnya tetap tersimpan (soft delete + alasan).
   */
  async cancelReceivablePayment(
    business_id: string,
    customerId: string,
    receivableId: string,
    paymentId: string,
    actor: AuditActor,
    dto: CancelReceivablePaymentDto,
  ) {
    const customer = await this.getOne(business_id, customerId);

    return this.prisma.$transaction(async (tx) => {
      // Kunci yang sama dengan pencatatan cicilan: dua pembatalan paralel antre.
      await tx.$queryRaw`
        SELECT id FROM customer_receivables
        WHERE id = ${receivableId} AND customer_id = ${customerId} AND business_id = ${business_id}
        FOR NO KEY UPDATE
      `;
      const receivable = await tx.customerReceivable.findFirst({
        where: { id: receivableId, customer_id: customerId, business_id },
        include: { transaction: { select: { transaction_number: true } } },
      });
      if (!receivable) throw new NotFoundException("Piutang tidak ditemukan");
      const payment = await tx.receivablePayment.findFirst({ where: { id: paymentId, receivable_id: receivableId } });
      if (!payment) throw new NotFoundException("Cicilan tidak ditemukan");
      if (payment.deleted_at) throw new ConflictException("Cicilan ini sudah dibatalkan");
      if (receivable.status === "written_off") throw new BadRequestException("Piutang ini sudah ditutup");

      await tx.receivablePayment.update({
        where: { id: paymentId },
        data: { deleted_at: new Date(), cancel_reason: dto.reason },
      });
      const amountPaid = new Prisma.Decimal(receivable.amount_paid).minus(payment.amount);
      const status = amountPaid.greaterThanOrEqualTo(receivable.amount)
        ? "paid"
        : amountPaid.greaterThan(0)
          ? "partially_paid"
          : "outstanding";
      await tx.customerReceivable.update({ where: { id: receivableId }, data: { amount_paid: amountPaid, status } });

      const returnedFromDrawer = await this.cashdrawer.cancelInstallment(tx, {
        business_id,
        userId: actor.userId,
        receivable_payment_id: paymentId,
        label: this.installmentLabel(customer.name, receivable.transaction?.transaction_number),
      });

      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.CANCEL_RECEIVABLE_PAYMENT,
        entityType: "customer",
        entityId: customerId,
        oldValue: { amount: payment.amount.toString(), payment_id: paymentId, receivable_id: receivableId },
        newValue: { reason: dto.reason, returned_from_drawer: returnedFromDrawer },
        ip: actor.ip,
      });

      return { id: paymentId, paid_to_drawer: payment.paid_to_drawer, returned_from_drawer: returnedFromDrawer };
    });
  }

  /** Nama pelanggan boleh kosong di skema. */
  private installmentLabel(name: string | null, transactionNumber: string | undefined) {
    return [name ?? "Pelanggan", transactionNumber].filter(Boolean).join(" · ");
  }
}
