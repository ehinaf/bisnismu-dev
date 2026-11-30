import { Test } from "@nestjs/testing";
import { NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { ReportService } from "./report.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("ReportService", () => {
  let service: ReportService;
  let prisma: {
    outlet: { findFirst: jest.Mock };
    business: { findUnique: jest.Mock };
    v_daily_sales: { findMany: jest.Mock };
    expense: { groupBy: jest.Mock; findMany: jest.Mock };
    expenseCategory: { findMany: jest.Mock };
    item: { findMany: jest.Mock };
    transaction: { aggregate: jest.Mock };
    transactionItem: { groupBy: jest.Mock };
    payment: { groupBy: jest.Mock };
    paymentChannel: { findMany: jest.Mock };
  };

  beforeEach(async () => {
    prisma = {
      outlet: { findFirst: jest.fn().mockResolvedValue({ id: "outlet-1", business_id: "biz-1" }) },
      business: { findUnique: jest.fn().mockResolvedValue({ timezone: "Asia/Jakarta" }) },
      v_daily_sales: { findMany: jest.fn() },
      expense: { groupBy: jest.fn().mockResolvedValue([]), findMany: jest.fn() },
      expenseCategory: { findMany: jest.fn().mockResolvedValue([]) },
      item: { findMany: jest.fn().mockResolvedValue([]) },
      transaction: { aggregate: jest.fn().mockResolvedValue({ _sum: { change_due: null } }) },
      transactionItem: { groupBy: jest.fn() },
      payment: { groupBy: jest.fn() },
      paymentChannel: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [ReportService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(ReportService);
  });

  describe("dailySales", () => {
    it("mengonversi transaction_count dari BigInt (hasil view) ke number, supaya bisa di-JSON.stringify", async () => {
      prisma.v_daily_sales.findMany.mockResolvedValue([
        {
          sales_date: new Date("2026-07-01"),
          transaction_count: 7n,
          gross_sales: new Prisma.Decimal(199000),
          total_discounts: new Prisma.Decimal(0),
          total_taxes: new Prisma.Decimal(0),
          gross_profit: new Prisma.Decimal(97200),
        },
      ]);

      const result = await service.dailySales("biz-1", { outlet_id: "outlet-1" });

      expect(typeof result[0].transaction_count).toBe("number");
      expect(result[0].transaction_count).toBe(7);
      expect(() => JSON.stringify(result)).not.toThrow();
    });
  });

  describe("profitLoss", () => {
    it("menolak jika outlet bukan milik business", async () => {
      prisma.outlet.findFirst.mockResolvedValue(null);
      await expect(service.profitLoss("biz-1", { outlet_id: "outlet-x" })).rejects.toThrow(NotFoundException);
    });

    it("menghitung net_profit = gross_profit - total_expenses", async () => {
      prisma.v_daily_sales.findMany.mockResolvedValue([
        {
          transaction_count: 5n,
          gross_sales: new Prisma.Decimal(500000),
          total_discounts: new Prisma.Decimal(0),
          total_taxes: new Prisma.Decimal(50000),
          gross_profit: new Prisma.Decimal(200000),
        },
        {
          transaction_count: 3n,
          gross_sales: new Prisma.Decimal(300000),
          total_discounts: new Prisma.Decimal(0),
          total_taxes: new Prisma.Decimal(30000),
          gross_profit: new Prisma.Decimal(120000),
        },
      ]);
      prisma.expense.groupBy.mockResolvedValue([
        { category_id: null, _sum: { amount: new Prisma.Decimal(25000) } },
        { category_id: "cat-1", _sum: { amount: new Prisma.Decimal(75000) } },
      ]);
      prisma.expenseCategory.findMany.mockResolvedValue([{ id: "cat-1", name: "Listrik" }]);

      const result = await service.profitLoss("biz-1", { outlet_id: "outlet-1" });

      expect(result.transaction_count).toBe(8);
      expect(result.gross_sales.toNumber()).toBe(800000);
      expect(result.gross_profit.toNumber()).toBe(320000);
      expect(result.total_expenses.toNumber()).toBe(100000);
      expect(result.net_profit.toNumber()).toBe(220000); // 320000 - 100000
      // Pengeluaran terhapus tidak boleh ikut mengurangi laba.
      expect(prisma.expense.groupBy.mock.calls[0][0].where).toMatchObject({ business_id: "biz-1", deleted_at: null });
      expect(result.expenses_by_category.map((c) => [c.category_name, c.total_amount.toNumber()])).toEqual([
        ["Listrik", 75000],
        ["Tanpa kategori", 25000],
      ]);
    });

    it("net_profit tetap benar walau tidak ada expense sama sekali", async () => {
      prisma.v_daily_sales.findMany.mockResolvedValue([
        {
          transaction_count: 1n,
          gross_sales: new Prisma.Decimal(100000),
          total_discounts: new Prisma.Decimal(0),
          total_taxes: new Prisma.Decimal(0),
          gross_profit: new Prisma.Decimal(50000),
        },
      ]);
      const result = await service.profitLoss("biz-1", { outlet_id: "outlet-1" });

      expect(result.net_profit.toNumber()).toBe(50000);
    });
  });

  describe("topItems", () => {
    it("menyertakan satuan dan HPP (Σ modal saat terjual × qty) per produk", async () => {
      prisma.transactionItem.groupBy
        .mockResolvedValueOnce([
          {
            item_id: "item-1",
            item_name_snapshot: "Nasi Goreng",
            _sum: { quantity: new Prisma.Decimal(10), subtotal: new Prisma.Decimal(200000) },
          },
        ])
        // Modal berubah di tengah periode → dua kelompok modal.
        .mockResolvedValueOnce([
          {
            item_id: "item-1",
            item_name_snapshot: "Nasi Goreng",
            unit_cost_snapshot: new Prisma.Decimal(8000),
            _sum: { quantity: new Prisma.Decimal(6) },
          },
          {
            item_id: "item-1",
            item_name_snapshot: "Nasi Goreng",
            unit_cost_snapshot: new Prisma.Decimal(9000),
            _sum: { quantity: new Prisma.Decimal(4) },
          },
        ]);
      prisma.item.findMany.mockResolvedValue([{ id: "item-1", unit: { symbol: "porsi" } }]);

      const [row] = await service.topItems("biz-1", { outlet_id: "outlet-1", limit: 5 });

      expect(row.unit_symbol).toBe("porsi");
      expect(row.total_cost.toNumber()).toBe(84000); // 6×8000 + 4×9000
      expect(prisma.transactionItem.groupBy).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ take: 5, orderBy: { _sum: { subtotal: "desc" } } }),
      );
      // Refund tanpa pengembalian stok tidak boleh mengurangi HPP.
      expect(prisma.transactionItem.groupBy.mock.calls[1][0].where.OR).toEqual([
        { refunded_item_id: null },
        { notes: null },
      ]);
      expect(prisma.item.findMany.mock.calls[0][0].where.business_id).toBe("biz-1");
    });

    it("`to` mencakup SELURUH hari itu (jam dinding usaha) untuk kolom TIMESTAMPTZ (completed_at)", async () => {
      prisma.transactionItem.groupBy.mockResolvedValue([]);

      await service.topItems("biz-1", { outlet_id: "outlet-1", from: "2026-07-01", to: "2026-07-12" });

      const callArgs = prisma.transactionItem.groupBy.mock.calls[0][0];
      const completedAtFilter = callArgs.where.transaction.completed_at;
      // Batas = 1 Jul 00:00 WIB s.d. sebelum 13 Jul 00:00 WIB (bukan tengah malam UTC).
      expect(completedAtFilter.gte.toISOString()).toBe("2026-06-30T17:00:00.000Z");
      expect(completedAtFilter.lt.toISOString()).toBe("2026-07-12T17:00:00.000Z");
      expect(completedAtFilter.lte).toBeUndefined();
      // 12 Jul 23:00 WIB masuk; 13 Jul 00:30 WIB tidak; 1 Jul 00:30 WIB masuk.
      expect(new Date("2026-07-12T16:00:00.000Z") < completedAtFilter.lt).toBe(true);
      expect(new Date("2026-07-12T17:30:00.000Z") < completedAtFilter.lt).toBe(false);
      expect(new Date("2026-06-30T17:30:00.000Z") >= completedAtFilter.gte).toBe(true);
    });

    it("memakai zona waktu usaha (WITA) untuk batas hari", async () => {
      prisma.business.findUnique.mockResolvedValue({ timezone: "Asia/Makassar" });
      prisma.payment.groupBy.mockResolvedValue([]);

      await service.paymentMethods("biz-1", { outlet_id: "outlet-1", from: "2026-07-01", to: "2026-07-01" });

      const completedAtFilter = prisma.payment.groupBy.mock.calls[0][0].where.transaction.completed_at;
      expect(completedAtFilter.gte.toISOString()).toBe("2026-06-30T16:00:00.000Z");
      expect(completedAtFilter.lt.toISOString()).toBe("2026-07-01T16:00:00.000Z");
    });
  });

  describe("paymentMethods", () => {
    const group = (channel: string, name: string, amount: number, is_receivable = false) => ({
      payment_channel_id: channel,
      channel_name_snapshot: name,
      is_receivable,
      _sum: { amount: new Prisma.Decimal(amount) },
      _count: { _all: 2 },
    });

    it("tunai bersih setelah kembalian, kasbon baris sendiri, jumlah = total penjualan", async () => {
      prisma.payment.groupBy.mockResolvedValue([
        group("ch-cash", "Tunai", 150000),
        group("ch-cash", "Tunai", 40000, true),
        group("ch-qris", "QRIS", 60000),
      ]);
      prisma.paymentChannel.findMany.mockResolvedValue([
        { id: "ch-cash", channel_type: "cash" },
        { id: "ch-qris", channel_type: "qris" },
      ]);
      prisma.transaction.aggregate.mockResolvedValue({ _sum: { change_due: new Prisma.Decimal(100000) } });

      const result = await service.paymentMethods("biz-1", { outlet_id: "outlet-1" });

      expect(result.map((r) => [r.channel_name, r.channel_type, r.total_amount.toNumber()])).toEqual([
        ["QRIS", "qris", 60000],
        ["Tunai", "cash", 50000],
        ["Kasbon", "receivable", 40000],
      ]);
      expect(prisma.transaction.aggregate.mock.calls[0][0].where.business_id).toBe("biz-1");
    });
  });
});
