import { Test } from "@nestjs/testing";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { DiscountService } from "./discount.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("DiscountService", () => {
  let service: DiscountService;
  let prisma: {
    discount: { findMany: jest.Mock; findFirst: jest.Mock; create: jest.Mock; update: jest.Mock };
    business: { findUnique: jest.Mock };
    auditLog: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  const actor = { userId: "user-1" };
  const row = {
    id: "disc-1",
    name: "Promo",
    discount_type: "percentage",
    value: new Prisma.Decimal(10),
    scope: "all_items",
    conditions: {},
    start_date: null,
    end_date: null,
    is_active: true,
  };

  beforeEach(async () => {
    prisma = {
      discount: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
      business: { findUnique: jest.fn().mockResolvedValue({ timezone: "Asia/Jakarta" }) },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn((run: (tx: unknown) => unknown) => run(prisma)),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [DiscountService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(DiscountService);
  });

  it("create() menyisipkan business_id dari param dan mencatat audit", async () => {
    prisma.discount.create.mockResolvedValue(row);
    await service.create("biz-1", { name: "Promo 10%", discount_type: "percentage", value: 10, end_date: "2026-12-31" }, actor);

    expect(prisma.discount.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        business_id: "biz-1",
        value: new Prisma.Decimal(10),
        scope: "all_items",
        conditions: {},
        end_date: new Date("2026-12-31T16:59:59.999Z"),
      }),
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ business_id: "biz-1", user_id: "user-1", action: "create_discount" }),
    });
  });

  it("update() menolak jika diskon tidak ditemukan di business", async () => {
    prisma.discount.findFirst.mockResolvedValue(null);
    await expect(service.update("biz-1", "disc-x", { name: "Baru" }, actor)).rejects.toThrow(NotFoundException);
  });

  it("update() memeriksa persen terhadap data lama", async () => {
    prisma.discount.findFirst.mockResolvedValue(row);
    await expect(service.update("biz-1", "disc-1", { value: 150 }, actor)).rejects.toThrow(BadRequestException);
    expect(prisma.discount.update).not.toHaveBeenCalled();
  });

  it("update() bisa mengosongkan tanggal selesai", async () => {
    prisma.discount.findFirst.mockResolvedValue({ ...row, end_date: new Date("2026-12-31T16:59:59.999Z") });
    prisma.discount.update.mockResolvedValue(row);
    await service.update("biz-1", "disc-1", { end_date: null }, actor);

    expect(prisma.discount.update).toHaveBeenCalledWith({
      where: { id: "disc-1" },
      data: expect.objectContaining({ end_date: null, start_date: undefined, conditions: undefined }),
    });
  });

  it("softDelete() mengisi deleted_at dan mencatat audit", async () => {
    prisma.discount.findFirst.mockResolvedValue(row);
    prisma.discount.update.mockResolvedValue(row);

    await service.softDelete("biz-1", "disc-1", actor);

    expect(prisma.discount.update).toHaveBeenCalledWith({
      where: { id: "disc-1" },
      data: { deleted_at: expect.any(Date) },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: "delete_discount", entity_id: "disc-1" }),
    });
  });
});
