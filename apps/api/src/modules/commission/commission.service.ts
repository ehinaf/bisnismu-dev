import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";

@Injectable()
export class CommissionService {
  constructor(private readonly prisma: PrismaService) {}

  async list(businessId: string, from?: string, to?: string, staffId?: string) {
    await this.assertEnabled(businessId);
    return this.prisma.commissionEntry.findMany({
      where: { business_id: businessId, ...(staffId ? { user_id: staffId } : {}), ...(from || to ? { created_at: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lt: new Date(to) } : {}) } } : {}) },
      include: { user: { select: { id: true, name: true } }, transaction_item: { include: { transaction: { select: { id: true, transaction_number: true, status: true } }, item: { select: { name: true } } } } },
      orderBy: { created_at: "desc" },
      take: 500,
    });
  }

  // Dijumlahkan di database atas seluruh ledger — list() dibatasi 500 baris.
  async summary(businessId: string, staffId?: string) {
    await this.assertEnabled(businessId);
    const where = { business_id: businessId, ...(staffId ? { user_id: staffId } : {}) };
    const sumByStaff = (filter: Prisma.CommissionEntryWhereInput) =>
      this.prisma.commissionEntry.groupBy({ by: ["user_id"], where: { ...where, ...filter }, _sum: { amount: true } });
    const [balances, earned, paid] = await Promise.all([
      sumByStaff({}),
      sumByStaff({ amount: { gt: 0 } }),
      sumByStaff({ amount: { gt: 0 }, is_paid: true }),
    ]);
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
        payable: Prisma.Decimal.max(balance.minus(paidAmount), 0),
      };
    });
  }

  async markPaid(businessId: string, actor: AuditActor, entryIds: string[]) {
    if (entryIds.length === 0) throw new BadRequestException("Pilih minimal satu entri komisi");
    return this.prisma.$transaction(async (tx) => {
      const uniqueIds = [...new Set(entryIds)];
      const rows = await tx.$queryRaw<Array<{ id: string; user_id: string; amount: Prisma.Decimal | string; is_paid: boolean }>>`
        SELECT id, user_id, amount, is_paid FROM commission_entries
        WHERE id = ANY(${uniqueIds}::uuid[]) AND business_id = ${businessId}
        ORDER BY user_id, id FOR UPDATE
      `;
      if (rows.length !== uniqueIds.length) throw new NotFoundException("Sebagian entri komisi tidak ditemukan");
      if (rows.some((row) => row.is_paid)) throw new ConflictException("Sebagian entri komisi sudah dibayar");
      if (rows.some((row) => new Prisma.Decimal(row.amount).lessThanOrEqualTo(0))) throw new BadRequestException("Entri koreksi negatif tidak dapat ditandai sebagai pembayaran");

      const userIds = [...new Set(rows.map((row) => row.user_id))];
      const allRows = await tx.commissionEntry.findMany({ where: { business_id: businessId, user_id: { in: userIds } }, orderBy: [{ user_id: "asc" }, { created_at: "asc" }] });
      for (const userId of userIds) {
        const userEntries = allRows.filter((entry) => entry.user_id === userId);
        const balance = userEntries.reduce((sum, entry) => sum.plus(entry.amount), new Prisma.Decimal(0));
        const paid = userEntries.filter((entry) => entry.is_paid).reduce((sum, entry) => sum.plus(entry.amount), new Prisma.Decimal(0));
        const requested = rows.filter((row) => row.user_id === userId).reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0));
        if (requested.greaterThan(Prisma.Decimal.max(balance.minus(paid), 0))) throw new BadRequestException("Pembayaran komisi melebihi saldo bersih karyawan");
      }

      const now = new Date();
      await tx.commissionEntry.updateMany({ where: { id: { in: uniqueIds }, business_id: businessId, is_paid: false }, data: { is_paid: true, paid_at: now } });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.PAY_COMMISSION, entityType: "commission_entry", newValue: { entry_ids: uniqueIds, amount: rows.reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0)).toString() }, ip: actor.ip });
      return tx.commissionEntry.findMany({ where: { id: { in: uniqueIds }, business_id: businessId }, include: { user: { select: { id: true, name: true } } } });
    });
  }

  private async assertEnabled(businessId: string) {
    const settings = await this.prisma.businessSetting.findUnique({ where: { business_id: businessId }, select: { enable_commission: true } });
    if (!settings?.enable_commission) throw new BadRequestException("Fitur komisi belum diaktifkan untuk bisnis ini");
  }
}
