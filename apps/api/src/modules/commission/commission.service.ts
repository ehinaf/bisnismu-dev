import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { resolveTimeZone, zonedParts } from "../../common/utils/business-time";
import { ExpenseService } from "../expense/expense.service";
import type { CommissionQueryDto } from "./dto/commission-query.dto";
import type { PayCommissionDto } from "./dto/pay-commission.dto";
import type { CancelCommissionPaymentDto } from "./dto/cancel-commission-payment.dto";

/** Kategori pengeluaran untuk pembayaran komisi; dibuat saat pertama dipakai. */
const EXPENSE_CATEGORY = "Komisi staf";

const dateRange = (from?: string, to?: string) =>
  from || to ? { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lt: new Date(to) } : {}) } : undefined;

const ZERO = new Prisma.Decimal(0);
const sum = (values: Array<Prisma.Decimal | string>) => values.reduce<Prisma.Decimal>((total, v) => total.plus(v), ZERO);

@Injectable()
export class CommissionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly expenses: ExpenseService,
  ) {}

  async list(businessId: string, query: CommissionQueryDto = {}) {
    await this.assertEnabled(businessId);
    const { from, to, staff_id, status } = query;
    const created = dateRange(from, to);
    return this.prisma.commissionEntry.findMany({
      where: {
        business_id: businessId,
        ...(staff_id ? { user_id: staff_id } : {}),
        ...(status === "unpaid" ? { is_paid: false } : {}),
        ...(status === "paid" ? { is_paid: true } : {}),
        ...(status === "deduction" ? { amount: { lt: 0 } } : {}),
        ...(created ? { created_at: created } : {}),
      },
      include: {
        user: { select: { id: true, name: true } },
        // Nama layanan dari snapshot transaksi, bukan katalog saat ini (aturan SNAPSHOT).
        transaction_item: {
          select: {
            id: true,
            item_name_snapshot: true,
            variant_name_snapshot: true,
            subtotal: true,
            transaction: { select: { id: true, transaction_number: true, status: true } },
          },
        },
      },
      orderBy: { created_at: "desc" },
      take: 500,
    });
  }

  // Dijumlahkan di database atas seluruh ledger — list() dibatasi 500 baris.
  async summary(businessId: string, staffId?: string, from?: string, to?: string) {
    await this.assertEnabled(businessId);
    const where = { business_id: businessId, ...(staffId ? { user_id: staffId } : {}) };
    const sumByStaff = (filter: Prisma.CommissionEntryWhereInput) =>
      this.prisma.commissionEntry.groupBy({ by: ["user_id"], where: { ...where, ...filter }, _sum: { amount: true } });
    const [balances, earned, paid] = await Promise.all([
      sumByStaff({}),
      sumByStaff({ amount: { gt: 0 } }),
      sumByStaff({ is_paid: true }),
    ]);
    const range = dateRange(from, to);
    const [periodRows, periodPaidRows] = range
      ? await Promise.all([sumByStaff({ created_at: range }), sumByStaff({ is_paid: true, paid_at: range })])
      : [balances, paid];
    const users = await this.prisma.user.findMany({
      where: { business_id: businessId, id: { in: balances.map((row) => row.user_id) } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    const amountOf = (rows: typeof balances, userId: string) =>
      new Prisma.Decimal(rows.find((row) => row.user_id === userId)?._sum.amount ?? 0);
    return users.map((user) => {
      const balance = amountOf(balances, user.id);
      const paidAmount = amountOf(paid, user.id);
      return {
        user_id: user.id,
        name: user.name,
        earned: amountOf(earned, user.id),
        paid: paidAmount,
        balance,
        // Negatif = potongan (refund/void atas komisi yang sudah dibayar), dipotong dari pembayaran berikutnya.
        payable: balance.minus(paidAmount),
        // Komisi bersih yang tercatat & yang dibayarkan dalam periode (tanpa periode = seluruhnya).
        period_amount: amountOf(periodRows, user.id),
        period_paid: amountOf(periodPaidRows, user.id),
      };
    });
  }

  /** Riwayat pembayaran: entri yang dilunasi bersamaan (karyawan & waktu sama) = satu pembayaran. */
  async payments(businessId: string, staffId?: string, from?: string, to?: string) {
    await this.assertEnabled(businessId);
    const where: Prisma.CommissionEntryWhereInput = {
      business_id: businessId,
      ...(staffId ? { user_id: staffId } : {}),
      is_paid: true,
      paid_at: dateRange(from, to) ?? { not: null },
    };
    const by = ["user_id", "paid_at", "payout_expense_id"] satisfies Prisma.CommissionEntryScalarFieldEnum[];
    const rows = await this.prisma.commissionEntry.groupBy({
      by,
      where,
      _sum: { amount: true },
      orderBy: { paid_at: "desc" },
      take: 100,
    });
    if (rows.length === 0) return [];

    const expenseIds = rows.flatMap((row) => (row.payout_expense_id ? [row.payout_expense_id] : []));
    const [jobs, users, expenses] = await Promise.all([
      this.prisma.commissionEntry.groupBy({
        by,
        where: { ...where, paid_at: { in: rows.flatMap((row) => (row.paid_at ? [row.paid_at] : [])) }, amount: { gt: 0 } },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.user.findMany({
        where: { business_id: businessId, id: { in: rows.map((row) => row.user_id) } },
        select: { id: true, name: true },
      }),
      this.prisma.expense.findMany({
        where: { business_id: businessId, id: { in: expenseIds } },
        select: { id: true, outlet: { select: { name: true } }, _count: { select: { cash_movements: true } } },
      }),
    ]);

    return rows.map((row) => {
      const positive = jobs.find((j) => j.user_id === row.user_id && j.paid_at?.getTime() === row.paid_at?.getTime());
      const amount = new Prisma.Decimal(row._sum.amount ?? 0);
      const gross = new Prisma.Decimal(positive?._sum.amount ?? 0);
      const expense = expenses.find((e) => e.id === row.payout_expense_id);
      return {
        user_id: row.user_id,
        name: users.find((u) => u.id === row.user_id)?.name ?? "—",
        paid_at: row.paid_at,
        amount,
        jobs: positive?._count._all ?? 0,
        gross,
        deductions: gross.minus(amount),
        // null = dibayar sebelum komisi dicatat sebagai pengeluaran.
        expense: expense
          ? { id: expense.id, outlet_name: expense.outlet?.name ?? null, from_drawer: expense._count.cash_movements > 0 }
          : null,
      };
    });
  }

  async payPreview(businessId: string, userId: string) {
    await this.assertEnabled(businessId);
    const entries = await this.prisma.commissionEntry.findMany({
      where: { business_id: businessId, user_id: userId, is_paid: false },
      select: { amount: true, created_at: true },
      orderBy: { created_at: "asc" },
    });
    if (entries.length === 0) throw new NotFoundException("Tidak ada komisi terutang untuk karyawan ini");
    const amounts = entries.map((e) => new Prisma.Decimal(e.amount));
    const positive = amounts.filter((a) => a.greaterThan(0));
    const gross = sum(positive);
    const amount = sum(amounts);
    return {
      user_id: userId,
      jobs: positive.length,
      gross,
      deductions: gross.minus(amount),
      amount,
      first_at: entries[0].created_at,
      last_at: entries[entries.length - 1].created_at,
    };
  }

  /**
   * Bayar seluruh komisi terutang satu karyawan, termasuk potongan (entri negatif),
   * dan catat sebagai pengeluaran outlet (opsional dari uang laci) — semuanya atomik.
   * `amount` = angka yang dilihat pembayar; ditolak bila saldo sudah berubah.
   */
  async markPaid(businessId: string, actor: AuditActor, dto: PayCommissionDto) {
    const userId = dto.user_id;
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; amount: Prisma.Decimal | string }>>`
        SELECT id, amount FROM commission_entries
        WHERE business_id = ${businessId} AND user_id = ${userId} AND is_paid = false
        ORDER BY id FOR UPDATE
      `;
      if (rows.length === 0) throw new NotFoundException("Tidak ada komisi terutang untuk karyawan ini");
      const net = sum(rows.map((row) => row.amount));
      if (net.lessThanOrEqualTo(0)) throw new BadRequestException("Potongan masih lebih besar dari komisi — belum ada yang perlu dibayar");
      if (!net.equals(new Prisma.Decimal(String(dto.amount)))) throw new ConflictException("Saldo komisi sudah berubah — muat ulang lalu coba lagi");

      const staff = await tx.user.findFirst({ where: { id: userId, business_id: businessId }, select: { name: true } });
      if (!staff) throw new NotFoundException("Karyawan tidak ditemukan");
      const business = await tx.business.findUnique({ where: { id: businessId }, select: { timezone: true } });
      const category =
        (await tx.expenseCategory.findFirst({
          where: { business_id: businessId, name: { equals: EXPENSE_CATEGORY, mode: "insensitive" } },
          select: { id: true },
        })) ??
        (await tx.expenseCategory.create({ data: { business_id: businessId, name: EXPENSE_CATEGORY }, select: { id: true } }));

      const jobs = rows.filter((row) => new Prisma.Decimal(row.amount).greaterThan(0));
      const gross = sum(jobs.map((row) => row.amount));
      const paidAt = new Date();
      const expense = await this.expenses.createInTransaction(tx, businessId, actor.userId, {
        outlet_id: dto.outlet_id,
        category_id: category.id,
        amount: net,
        description: `Komisi ${staff.name} (${jobs.length} pekerjaan)`,
        expense_date: zonedParts(paidAt, resolveTimeZone(business?.timezone)).date,
        paid_from_drawer: dto.paid_from_drawer,
      });

      const ids = rows.map((row) => row.id);
      await tx.commissionEntry.updateMany({
        where: { id: { in: ids }, business_id: businessId },
        data: { is_paid: true, paid_at: paidAt, payout_expense_id: expense.id },
      });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.PAY_COMMISSION, entityType: "user", entityId: userId, newValue: { entry_ids: ids, amount: net.toString(), expense_id: expense.id, paid_from_drawer: !!dto.paid_from_drawer }, ip: actor.ip });
      return { user_id: userId, amount: net, entry_count: ids.length, jobs: jobs.length, gross, deductions: gross.minus(net), paid_at: paidAt, expense_id: expense.id };
    });
  }

  /**
   * Batalkan satu pembayaran (salah bayar / salah orang): komisinya kembali terutang
   * dan pengeluarannya dihapus — uang laci dikembalikan bila shift-nya masih buka.
   */
  async cancelPayment(businessId: string, actor: AuditActor, dto: CancelCommissionPaymentDto) {
    await this.assertEnabled(businessId);
    const paidAt = new Date(dto.paid_at);
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; amount: Prisma.Decimal | string; payout_expense_id: string | null }>>`
        SELECT id, amount, payout_expense_id FROM commission_entries
        WHERE business_id = ${businessId} AND user_id = ${dto.user_id} AND is_paid = true AND paid_at = ${paidAt}
        ORDER BY id FOR UPDATE
      `;
      if (rows.length === 0) throw new NotFoundException("Pembayaran komisi tidak ditemukan atau sudah dibatalkan");
      const ids = rows.map((row) => row.id);
      const expenseIds = [...new Set(rows.flatMap((row) => (row.payout_expense_id ? [row.payout_expense_id] : [])))];

      await tx.commissionEntry.updateMany({
        where: { id: { in: ids }, business_id: businessId },
        data: { is_paid: false, paid_at: null, payout_expense_id: null },
      });
      // Tautan sudah dilepas, jadi kunci "pengeluaran komisi" tidak berlaku lagi.
      for (const expenseId of expenseIds) {
        const alive = await tx.expense.count({ where: { id: expenseId, business_id: businessId, deleted_at: null } });
        if (alive > 0) await this.expenses.removeInTransaction(tx, businessId, expenseId, actor);
      }

      const amount = sum(rows.map((row) => row.amount));
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.CANCEL_COMMISSION_PAYMENT, entityType: "user", entityId: dto.user_id, oldValue: { entry_ids: ids, amount: amount.toString(), paid_at: paidAt.toISOString(), expense_ids: expenseIds }, newValue: { reason: dto.reason.trim() }, ip: actor.ip });
      return { user_id: dto.user_id, amount, entry_count: ids.length, expense_ids: expenseIds };
    });
  }

  private async assertEnabled(businessId: string) {
    const settings = await this.prisma.businessSetting.findUnique({ where: { business_id: businessId }, select: { enable_commission: true } });
    if (!settings?.enable_commission) throw new BadRequestException("Fitur komisi belum diaktifkan untuk bisnis ini");
  }
}
