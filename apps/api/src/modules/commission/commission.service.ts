import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";

@Injectable()
export class CommissionService {
  constructor(private readonly prisma: PrismaService) {}

  async list(businessId: string, from?: string, to?: string, staffId?: string, unpaidOnly = false) {
    await this.assertEnabled(businessId);
    return this.prisma.commissionEntry.findMany({
      where: { business_id: businessId, ...(staffId ? { user_id: staffId } : {}), ...(unpaidOnly ? { is_paid: false } : {}), ...(from || to ? { created_at: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lt: new Date(to) } : {}) } } : {}) },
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
      sumByStaff({ is_paid: true }),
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
        // Negatif = potongan (refund/void atas komisi yang sudah dibayar), dipotong dari pembayaran berikutnya.
        payable: balance.minus(paidAmount),
      };
    });
  }

  /**
   * Bayar seluruh komisi terutang satu karyawan, termasuk potongan (entri negatif).
   * `amount` = angka yang dilihat pembayar; ditolak bila saldo sudah berubah.
   */
  async markPaid(businessId: string, actor: AuditActor, userId: string, amount: number) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; amount: Prisma.Decimal | string }>>`
        SELECT id, amount FROM commission_entries
        WHERE business_id = ${businessId} AND user_id = ${userId} AND is_paid = false
        ORDER BY id FOR UPDATE
      `;
      if (rows.length === 0) throw new NotFoundException("Tidak ada komisi terutang untuk karyawan ini");
      const net = rows.reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0));
      if (net.lessThanOrEqualTo(0)) throw new BadRequestException("Potongan masih lebih besar dari komisi — belum ada yang perlu dibayar");
      if (!net.equals(new Prisma.Decimal(String(amount)))) throw new ConflictException("Saldo komisi sudah berubah — muat ulang lalu coba lagi");

      const ids = rows.map((row) => row.id);
      await tx.commissionEntry.updateMany({ where: { id: { in: ids }, business_id: businessId }, data: { is_paid: true, paid_at: new Date() } });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.PAY_COMMISSION, entityType: "user", entityId: userId, newValue: { entry_ids: ids, amount: net.toString() }, ip: actor.ip });
      return { user_id: userId, amount: net, entry_count: ids.length };
    });
  }

  private async assertEnabled(businessId: string) {
    const settings = await this.prisma.businessSetting.findUnique({ where: { business_id: businessId }, select: { enable_commission: true } });
    if (!settings?.enable_commission) throw new BadRequestException("Fitur komisi belum diaktifkan untuk bisnis ini");
  }
}
