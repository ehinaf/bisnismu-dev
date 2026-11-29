import { Test } from "@nestjs/testing";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PriceTierService } from "./price-tier.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("PriceTierService", () => {
  let service: PriceTierService;
  let prisma: {
    item: { findFirst: jest.Mock };
    itemVariant: { findFirst: jest.Mock; count: jest.Mock };
    priceTier: { findMany: jest.Mock; create: jest.Mock; findFirst: jest.Mock; update: jest.Mock };
    auditLog: { create: jest.Mock };
    $queryRaw: jest.Mock;
    $transaction: jest.Mock;
  };
  const actor = { userId: "user-1" };
  const row = {
    id: "tier-1",
    item_id: "item-1",
    variant_id: null,
    min_qty: new Prisma.Decimal(12),
    max_qty: null,
    price: new Prisma.Decimal(17000),
  };

  beforeEach(async () => {
    prisma = {
      item: { findFirst: jest.fn().mockResolvedValue({ id: "item-1", business_id: "biz-1", pricing_type: "fixed" }) },
      itemVariant: { findFirst: jest.fn(), count: jest.fn().mockResolvedValue(0) },
      priceTier: { findMany: jest.fn(), create: jest.fn().mockResolvedValue(row), findFirst: jest.fn(), update: jest.fn().mockResolvedValue(row) },
      auditLog: { create: jest.fn() },
      $queryRaw: jest.fn(),
      $transaction: jest.fn((run: (tx: unknown) => unknown) => run(prisma)),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [PriceTierService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(PriceTierService);
  });

  it("menolak jika item bukan milik business", async () => {
    prisma.item.findFirst.mockResolvedValue(null);
    await expect(service.create("biz-1", "item-x", { min_qty: 12, price: 17000 }, actor)).rejects.toThrow(NotFoundException);
  });

  it("create() menyisipkan item_id dari param dan mencatat audit", async () => {
    await service.create("biz-1", "item-1", { min_qty: 12, price: 17000 }, actor);

    expect(prisma.priceTier.create).toHaveBeenCalledWith({
      data: { item_id: "item-1", variant_id: null, min_qty: new Prisma.Decimal(12), max_qty: null, price: new Prisma.Decimal(17000) },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: "create_price_tier", entity_id: "tier-1" }),
    });
  });

  it("menolak varian produk lain dan tier tanpa varian pada produk bervarian", async () => {
    prisma.itemVariant.findFirst.mockResolvedValue(null);
    await expect(
      service.create("biz-1", "item-1", { variant_id: "var-asing", min_qty: 12, price: 1 }, actor),
    ).rejects.toThrow(NotFoundException);

    prisma.itemVariant.count.mockResolvedValue(2);
    await expect(service.create("biz-1", "item-1", { min_qty: 12, price: 1 }, actor)).rejects.toThrow(BadRequestException);
    expect(prisma.priceTier.create).not.toHaveBeenCalled();
  });

  it("menolak maksimal di bawah minimal dan minimal yang sudah ada", async () => {
    await expect(
      service.create("biz-1", "item-1", { min_qty: 12, max_qty: 6, price: 1 }, actor),
    ).rejects.toThrow(BadRequestException);

    prisma.priceTier.findFirst.mockResolvedValue({ id: "tier-lain" });
    await expect(service.create("biz-1", "item-1", { min_qty: 12, price: 1 }, actor)).rejects.toThrow(ConflictException);
  });

  it("update() menolak jika tier tidak ditemukan", async () => {
    prisma.priceTier.findFirst.mockResolvedValue(null);
    await expect(service.update("biz-1", "item-1", "tier-x", { price: 1000 }, actor)).rejects.toThrow(NotFoundException);
  });

  it("softDelete() mengisi deleted_at, bukan menghapus baris", async () => {
    prisma.priceTier.findFirst.mockResolvedValue(row);
    await service.softDelete("biz-1", "item-1", "tier-1", actor);

    expect(prisma.priceTier.update).toHaveBeenCalledWith({
      where: { id: "tier-1" },
      data: { deleted_at: expect.any(Date) },
    });
  });
});
