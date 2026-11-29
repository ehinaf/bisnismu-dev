import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { CommissionService } from "./commission.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("CommissionService", () => {
  let service: CommissionService;
  let prisma: any;
  let tx: any;

  beforeEach(() => {
    tx = {
      commissionEntry: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn(),
    };
    prisma = {
      businessSetting: { findUnique: jest.fn().mockResolvedValue({ enable_commission: true }) },
      commissionEntry: { findMany: jest.fn().mockResolvedValue([]), groupBy: jest.fn() },
      user: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    service = new CommissionService(prisma as PrismaService);
  });

  it("merangkum ledger bersih dan saldo payable", async () => {
    prisma.commissionEntry.groupBy
      .mockResolvedValueOnce([{ user_id: "staff-1", _sum: { amount: new Prisma.Decimal(25000) } }]) // saldo bersih
      .mockResolvedValueOnce([{ user_id: "staff-1", _sum: { amount: new Prisma.Decimal(30000) } }]) // total diperoleh
      .mockResolvedValueOnce([{ user_id: "staff-1", _sum: { amount: new Prisma.Decimal(10000) } }]); // sudah dibayar
    prisma.user.findMany.mockResolvedValue([{ id: "staff-1", name: "Sari" }]);

    const result = await service.summary("biz");

    expect(result[0].earned.toString()).toBe("30000");
    expect(result[0].paid.toString()).toBe("10000");
    expect(result[0].balance.toString()).toBe("25000");
    expect(result[0].payable.toString()).toBe("15000");
  });

  const pay = (amount: number) => service.markPaid("biz", { userId: "manager-1", ip: "127.0.0.1" }, "staff-1", amount);

  it("membayar seluruh entri terutang termasuk potongan, dengan jumlah bersih", async () => {
    tx.$queryRaw.mockResolvedValueOnce([
      { id: "entry-1", amount: new Prisma.Decimal(10000) },
      { id: "entry-2", amount: new Prisma.Decimal(-4000) },
    ]);

    const result = await pay(6000);

    expect(result.amount.toString()).toBe("6000");
    expect(tx.commissionEntry.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["entry-1", "entry-2"] }, business_id: "biz" }, data: { is_paid: true, paid_at: expect.any(Date) } });
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "pay_commission" }) }));
  });

  it("menolak bila potongan lebih besar dari komisi", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "entry-1", amount: new Prisma.Decimal(-5000) }]);

    await expect(pay(5000)).rejects.toThrow(BadRequestException);
    expect(tx.commissionEntry.updateMany).not.toHaveBeenCalled();
  });

  it("menolak bila saldo sudah berubah sejak ditampilkan", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "entry-1", amount: new Prisma.Decimal(20000) }]);

    await expect(pay(15000)).rejects.toThrow(ConflictException);
    expect(tx.commissionEntry.updateMany).not.toHaveBeenCalled();
  });

  it("menolak karyawan tanpa komisi terutang (termasuk milik bisnis lain)", async () => {
    tx.$queryRaw.mockResolvedValueOnce([]);

    await expect(pay(1000)).rejects.toThrow(NotFoundException);
  });

  it("menolak akses saat fitur komisi dimatikan", async () => {
    prisma.businessSetting.findUnique.mockResolvedValue({ enable_commission: false });

    await expect(service.list("biz")).rejects.toThrow(BadRequestException);
  });
});
