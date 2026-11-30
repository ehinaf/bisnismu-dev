import { Test } from "@nestjs/testing";
import { NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { ExpenseService } from "./expense.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("ExpenseService", () => {
  let service: ExpenseService;
  let prisma: {
    expense: { findMany: jest.Mock; findFirst: jest.Mock; create: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
    outlet: { findFirst: jest.Mock };
    expenseCategory: { findFirst: jest.Mock };
    auditLog: { create: jest.Mock };
    $transaction: jest.Mock;
  };

  const actor = { userId: "user-1", ip: "127.0.0.1" };
  const row = (over: Record<string, unknown> = {}) => ({
    id: "exp-1",
    business_id: "biz-1",
    outlet_id: "outlet-1",
    category_id: "cat-1",
    category: { name: "Listrik" },
    amount: new Prisma.Decimal("50000"),
    expense_date: new Date("2026-10-23T00:00:00.000Z"),
    description: "Token",
    ...over,
  });

  beforeEach(async () => {
    prisma = {
      expense: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      outlet: { findFirst: jest.fn().mockResolvedValue({ id: "outlet-1" }) },
      expenseCategory: { findFirst: jest.fn().mockResolvedValue({ id: "cat-1" }) },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn((run: (tx: unknown) => unknown) => run(prisma)),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [ExpenseService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(ExpenseService);
  });

  it("create() menyisipkan business_id dan created_by dari konteks, nominal sebagai Decimal", async () => {
    prisma.expense.create.mockResolvedValue({});
    await service.create("biz-1", "user-1", { amount: 50000.5, description: "Beli galon", expense_date: "2026-10-23" });

    const data = prisma.expense.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ description: "Beli galon", business_id: "biz-1", created_by: "user-1" });
    expect(data.amount).toBeInstanceOf(Prisma.Decimal);
    expect(data.amount.toString()).toBe("50000.5");
    expect(data.expense_date).toEqual(new Date("2026-10-23T00:00:00.000Z"));
  });

  it("create() menolak outlet atau kategori milik bisnis lain", async () => {
    prisma.outlet.findFirst.mockResolvedValueOnce(null);
    await expect(service.create("biz-1", "user-1", { amount: 1000, outlet_id: "outlet-lain" })).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.outlet.findFirst).toHaveBeenCalledWith({ where: { id: "outlet-lain", business_id: "biz-1", deleted_at: null } });

    prisma.expenseCategory.findFirst.mockResolvedValueOnce(null);
    await expect(service.create("biz-1", "user-1", { amount: 1000, category_id: "cat-lain" })).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.expenseCategory.findFirst).toHaveBeenCalledWith({ where: { id: "cat-lain", business_id: "biz-1" } });
    expect(prisma.expense.create).not.toHaveBeenCalled();
  });

  it("list() memfilter berdasar outlet_id dan rentang tanggal jika diberikan", async () => {
    prisma.expense.findMany.mockResolvedValue([]);
    await service.list("biz-1", { outlet_id: "outlet-1", from: "2026-01-01", to: "2026-01-31" });

    expect(prisma.expense.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          business_id: "biz-1",
          deleted_at: null,
          outlet_id: "outlet-1",
          expense_date: { gte: new Date("2026-01-01"), lte: new Date("2026-01-31") },
        },
      }),
    );
  });

  it("getOne() melempar NotFoundException jika tidak ditemukan", async () => {
    prisma.expense.findFirst.mockResolvedValue(null);
    await expect(service.getOne("biz-1", "exp-x")).rejects.toThrow(NotFoundException);
  });

  it("update() menolak jika expense milik business lain atau sudah dihapus", async () => {
    prisma.expense.findFirst.mockResolvedValue(null);
    await expect(service.update("biz-1", "exp-x", { amount: 1000 }, actor)).rejects.toThrow(NotFoundException);
    expect(prisma.expense.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "exp-x", business_id: "biz-1", deleted_at: null } }),
    );
    expect(prisma.expense.update).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it("update() menolak kategori milik bisnis lain", async () => {
    prisma.expense.findFirst.mockResolvedValue(row());
    prisma.expenseCategory.findFirst.mockResolvedValueOnce(null);
    await expect(service.update("biz-1", "exp-1", { category_id: "cat-lain" }, actor)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.expense.update).not.toHaveBeenCalled();
  });

  it("update() menyimpan nominal sebagai Decimal dan mencatat nilai lama & baru di audit_logs", async () => {
    prisma.expense.findFirst.mockResolvedValue(row());
    prisma.expense.update.mockResolvedValue(row({ amount: new Prisma.Decimal("75000") }));
    await service.update("biz-1", "exp-1", { amount: 75000 }, actor);

    expect(prisma.expense.update.mock.calls[0][0].data.amount.toString()).toBe("75000");
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({
      business_id: "biz-1",
      user_id: "user-1",
      action: "update_expense",
      entity_type: "expense",
      entity_id: "exp-1",
      old_value: { amount: "50000.00", category_name: "Listrik", expense_date: "2026-10-23" },
      new_value: { amount: "75000.00" },
    });
  });

  it("update() tanpa perubahan tidak menambah audit log", async () => {
    prisma.expense.findFirst.mockResolvedValue(row());
    prisma.expense.update.mockResolvedValue(row());
    await service.update("biz-1", "exp-1", { amount: 50000 }, actor);

    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it("update() bisa melepas kategori dan mengosongkan keterangan", async () => {
    prisma.expense.findFirst.mockResolvedValue(row());
    prisma.expense.update.mockResolvedValue(row({ category_id: null, category: null, description: null }));
    await service.update("biz-1", "exp-1", { category_id: null, description: "  " }, actor);

    expect(prisma.expenseCategory.findFirst).not.toHaveBeenCalled();
    expect(prisma.expense.update.mock.calls[0][0].data).toMatchObject({ category_id: null, description: null });
  });

  it("softDelete() mengisi deleted_at (bukan hard delete) dan mencatat audit log", async () => {
    prisma.expense.findFirst.mockResolvedValue(row());
    await expect(service.softDelete("biz-1", "exp-1", actor)).resolves.toEqual({ id: "exp-1" });

    expect(prisma.expense.updateMany).toHaveBeenCalledWith({
      where: { id: "exp-1", business_id: "biz-1", deleted_at: null },
      data: { deleted_at: expect.any(Date) },
    });
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({
      action: "delete_expense",
      entity_id: "exp-1",
      old_value: { amount: "50000.00", description: "Token" },
    });
  });

  it("softDelete() menolak catatan yang tidak ada atau keburu dihapus, tanpa audit log", async () => {
    prisma.expense.findFirst.mockResolvedValueOnce(null);
    await expect(service.softDelete("biz-1", "exp-x", actor)).rejects.toThrow(NotFoundException);

    prisma.expense.findFirst.mockResolvedValue(row());
    prisma.expense.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.softDelete("biz-1", "exp-1", actor)).rejects.toThrow(NotFoundException);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});
