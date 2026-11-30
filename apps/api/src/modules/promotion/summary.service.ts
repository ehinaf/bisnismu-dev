import { Injectable } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";

const usage = (id: string | null, total: Prisma.Decimal | null, transaction_count: number) => ({
  id,
  total: total ?? new Prisma.Decimal(0),
  transaction_count,
});

@Injectable()
export class SummaryService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Total diskon yang sudah diberikan tiap promo & voucher, sepanjang waktu.
   * Yang batal atau direfund penuh tidak dihitung; refund sebagian tetap
   * dihitung utuh karena baris refund tidak mencatat promo asalnya.
   */
  async usage(business_id: string) {
    const transaction = {
      business_id,
      transaction_type: "sale",
      status: { in: ["completed", "partially_refunded"] },
    } satisfies Prisma.TransactionWhereInput;

    const [discounts, vouchers] = await Promise.all([
      this.prisma.transactionDiscount.groupBy({
        by: ["discount_id"],
        where: { transaction },
        _sum: { amount_applied: true },
        _count: { _all: true },
      }),
      this.prisma.voucherRedemption.groupBy({
        by: ["voucher_id"],
        where: { transaction: { is: transaction } },
        _sum: { amount_applied: true },
        _count: { _all: true },
      }),
    ]);

    return {
      discounts: discounts.map((r) => usage(r.discount_id, r._sum.amount_applied, r._count._all)),
      vouchers: vouchers.map((r) => usage(r.voucher_id, r._sum.amount_applied, r._count._all)),
    };
  }
}
