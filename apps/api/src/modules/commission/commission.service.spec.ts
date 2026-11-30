import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { CommissionService } from "./commission.service";
import { PrismaService } from "../../prisma/prisma.service";
import type { ExpenseService } from "../expense/expense.service";

describe("CommissionService", () => {
  let service: CommissionService;
  let prisma: any;
  let tx: any;
  let expenses: { createInTransaction: jest.Mock };

  beforeEach(() => {
    tx = {
      commissionEntry: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      user: { findFirst: jest.fn().mockResolvedValue({ name: "Sari" }) },
      business: { findUnique: jest.fn().mockResolvedValue({ timezone: "Asia/Jakarta" }) },
      expenseCategory: { findFirst: jest.fn().mockResolvedValue({ id: "cat-komisi" }), create: jest.fn().mockResolvedValue({ id: "cat-baru" }) },
      $queryRaw: jest.fn(),
    };
    expenses = { createInTransaction: jest.fn().mockResolvedValue({ id: "exp-1" }) };
    prisma = {
      businessSetting: { findUnique: jest.fn().mockResolvedValue({ enable_commission: true }) },
      commissionEntry: { findMany: jest.fn().mockResolvedValue([]), groupBy: jest.fn() },
      expense: { findMany: jest.fn().mockResolvedValue([]) },
      user: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    service = new CommissionService(prisma as PrismaService, expenses as unknown as ExpenseService);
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

  const pay = (amount: number, paid_from_drawer?: boolean) =>
    service.markPaid("biz", { userId: "manager-1", ip: "127.0.0.1" }, { user_id: "staff-1", amount, outlet_id: "outlet-1", paid_from_drawer });

  it("membayar seluruh entri terutang termasuk potongan, dengan jumlah bersih", async () => {
    tx.$queryRaw.mockResolvedValueOnce([
      { id: "entry-1", amount: new Prisma.Decimal(10000) },
      { id: "entry-2", amount: new Prisma.Decimal(-4000) },
    ]);

    const result = await pay(6000);

    expect(result.amount.toString()).toBe("6000");
    expect(tx.commissionEntry.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["entry-1", "entry-2"] }, business_id: "biz" }, data: { is_paid: true, paid_at: expect.any(Date), payout_expense_id: "exp-1" } });
    expect([result.gross.toString(), result.deductions.toString(), result.jobs]).toEqual(["10000", "4000", 1]);
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "pay_commission" }) }));
  });

  it("mencatat pembayaran sebagai pengeluaran outlet senilai bersihnya, opsional dari laci", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "entry-1", amount: new Prisma.Decimal(10000) }]);

    await pay(10000, true);

    expect(expenses.createInTransaction).toHaveBeenCalledWith(
      tx,
      "biz",
      "manager-1",
      expect.objectContaining({ outlet_id: "outlet-1", category_id: "cat-komisi", description: "Komisi Sari (1 pekerjaan)", paid_from_drawer: true }),
    );
    expect(expenses.createInTransaction.mock.calls[0][3].amount.toString()).toBe("10000");
    expect(tx.expenseCategory.create).not.toHaveBeenCalled();
  });

  it("membuat kategori Komisi staf bila belum ada", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "entry-1", amount: new Prisma.Decimal(10000) }]);
    tx.expenseCategory.findFirst.mockResolvedValue(null);

    await pay(10000);

    expect(tx.expenseCategory.create).toHaveBeenCalledWith({ data: { business_id: "biz", name: "Komisi staf" }, select: { id: true } });
    expect(expenses.createInTransaction.mock.calls[0][3].category_id).toBe("cat-baru");
  });

  it("komisi tidak ditandai dibayar bila pengeluarannya gagal (mis. laci tertutup)", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "entry-1", amount: new Prisma.Decimal(10000) }]);
    expenses.createInTransaction.mockRejectedValue(new BadRequestException("Tidak ada laci terbuka"));

    await expect(pay(10000, true)).rejects.toThrow(BadRequestException);
    expect(tx.commissionEntry.updateMany).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it("merinci komisi dan potongan sebelum dibayar", async () => {
    prisma.commissionEntry.findMany.mockResolvedValue([
      { amount: new Prisma.Decimal(10000), created_at: new Date("2026-11-01") },
      { amount: new Prisma.Decimal(-4000), created_at: new Date("2026-11-02") },
    ]);

    const preview = await service.payPreview("biz", "staff-1");

    expect([preview.jobs, preview.gross.toString(), preview.deductions.toString(), preview.amount.toString()]).toEqual([1, "10000", "4000", "6000"]);
    expect(prisma.commissionEntry.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { business_id: "biz", user_id: "staff-1", is_paid: false } }));
  });

  it("riwayat pembayaran menggabungkan entri sekali bayar dengan pengeluarannya", async () => {
    const paidAt = new Date("2026-11-30T05:00:00.000Z");
    prisma.commissionEntry.groupBy
      .mockResolvedValueOnce([{ user_id: "staff-1", paid_at: paidAt, payout_expense_id: "exp-1", _sum: { amount: new Prisma.Decimal(6000) } }])
      .mockResolvedValueOnce([{ user_id: "staff-1", paid_at: paidAt, payout_expense_id: "exp-1", _sum: { amount: new Prisma.Decimal(10000) }, _count: { _all: 2 } }]);
    prisma.user.findMany.mockResolvedValue([{ id: "staff-1", name: "Sari" }]);
    prisma.expense.findMany.mockResolvedValue([{ id: "exp-1", outlet: { name: "Pusat" }, _count: { cash_movements: 1 } }]);

    const [payment] = await service.payments("biz");

    expect([payment.name, payment.jobs, payment.amount.toString(), payment.deductions.toString()]).toEqual(["Sari", 2, "6000", "4000"]);
    expect(payment.expense).toEqual({ id: "exp-1", outlet_name: "Pusat", from_drawer: true });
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
