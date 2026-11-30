import { Prisma } from "@bisnismu/db";
import { SummaryService } from "./summary.service";
import type { PrismaService } from "../../prisma/prisma.service";

describe("SummaryService", () => {
  const prisma = {
    transactionDiscount: { groupBy: jest.fn() },
    voucherRedemption: { groupBy: jest.fn() },
  };
  const service = new SummaryService(prisma as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  it("menjumlahkan per promo & voucher, hanya penjualan milik usaha yang tidak batal/refund penuh", async () => {
    prisma.transactionDiscount.groupBy.mockResolvedValue([
      { discount_id: "d-1", _sum: { amount_applied: new Prisma.Decimal("15000.00") }, _count: { _all: 3 } },
    ]);
    prisma.voucherRedemption.groupBy.mockResolvedValue([
      { voucher_id: "v-1", _sum: { amount_applied: null }, _count: { _all: 0 } },
    ]);

    const result = await service.usage("biz-1");

    expect(result.discounts).toEqual([{ id: "d-1", total: new Prisma.Decimal("15000.00"), transaction_count: 3 }]);
    expect(result.vouchers).toEqual([{ id: "v-1", total: new Prisma.Decimal(0), transaction_count: 0 }]);
    const expected = {
      business_id: "biz-1",
      transaction_type: "sale",
      status: { in: ["completed", "partially_refunded"] },
    };
    expect(prisma.transactionDiscount.groupBy.mock.calls[0][0].where).toEqual({ transaction: expected });
    expect(prisma.voucherRedemption.groupBy.mock.calls[0][0].where).toEqual({ transaction: { is: expected } });
  });
});
