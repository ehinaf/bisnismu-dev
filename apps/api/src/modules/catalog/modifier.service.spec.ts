import { Test } from "@nestjs/testing";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { ModifierService } from "./modifier.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("ModifierService", () => {
  let service: ModifierService;
  let prisma: {
    modifierGroup: { findFirst: jest.Mock };
    modifier: { findMany: jest.Mock; findFirst: jest.Mock; create: jest.Mock; update: jest.Mock };
    item: { findFirst: jest.Mock };
    auditLog: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  const actor = { userId: "user-1" };
  const row = {
    id: "mod-1",
    name: "Keju",
    price_adjustment: new Prisma.Decimal(3000),
    ingredient_item_id: "ing-1",
    ingredient_qty: new Prisma.Decimal("0.05"),
    is_active: true,
  };

  beforeEach(async () => {
    prisma = {
      modifierGroup: { findFirst: jest.fn().mockResolvedValue({ id: "grp-1", business_id: "biz-1" }) },
      modifier: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
      item: { findFirst: jest.fn() },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn((run: (tx: unknown) => unknown) => run(prisma)),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [ModifierService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(ModifierService);
  });

  it("menolak jika grup modifier bukan milik business", async () => {
    prisma.modifierGroup.findFirst.mockResolvedValue(null);
    await expect(service.create("biz-1", "grp-x", { name: "Keju" }, actor)).rejects.toThrow(NotFoundException);
  });

  it("create() menyisipkan modifier_group_id dari param dan mencatat audit", async () => {
    prisma.modifier.create.mockResolvedValue(row);
    await service.create("biz-1", "grp-1", { name: "Keju", price_adjustment: 3000 }, actor);

    expect(prisma.modifier.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ name: "Keju", price_adjustment: new Prisma.Decimal(3000), modifier_group_id: "grp-1" }),
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: "create_modifier", entity_id: "mod-1" }),
    });
  });

  it("menolak bahan milik usaha lain", async () => {
    prisma.item.findFirst.mockResolvedValue(null);
    await expect(
      service.create("biz-1", "grp-1", { name: "Keju", ingredient_item_id: "ing-asing", ingredient_qty: 1 }, actor),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.item.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "ing-asing", business_id: "biz-1", deleted_at: null } }),
    );
    expect(prisma.modifier.create).not.toHaveBeenCalled();
  });

  it("menolak bahan tanpa jumlah atau tanpa stok", async () => {
    await expect(
      service.create("biz-1", "grp-1", { name: "Keju", ingredient_item_id: "ing-1" }, actor),
    ).rejects.toThrow(BadRequestException);

    prisma.item.findFirst.mockResolvedValue({ track_stock: false, _count: { variants: 0 } });
    await expect(
      service.create("biz-1", "grp-1", { name: "Keju", ingredient_item_id: "ing-1", ingredient_qty: 1 }, actor),
    ).rejects.toThrow(BadRequestException);
  });

  it("update() menolak jika modifier tidak ditemukan", async () => {
    prisma.modifier.findFirst.mockResolvedValue(null);
    await expect(service.update("biz-1", "grp-1", "mod-x", { is_active: false }, actor)).rejects.toThrow(NotFoundException);
  });

  it("update() melepas bahan ikut menghapus jumlahnya", async () => {
    prisma.modifier.findFirst.mockResolvedValue(row);
    prisma.modifier.update.mockResolvedValue(row);
    await service.update("biz-1", "grp-1", "mod-1", { ingredient_item_id: null }, actor);

    expect(prisma.modifier.update).toHaveBeenCalledWith({
      where: { id: "mod-1" },
      data: expect.objectContaining({ ingredient_item_id: null, ingredient_qty: null }),
    });
  });

  it("update() bisa menonaktifkan modifier tanpa menyentuh bahan", async () => {
    prisma.modifier.findFirst.mockResolvedValue(row);
    prisma.modifier.update.mockResolvedValue(row);

    await service.update("biz-1", "grp-1", "mod-1", { is_active: false }, actor);

    expect(prisma.modifier.update).toHaveBeenCalledWith({
      where: { id: "mod-1" },
      data: { name: undefined, price_adjustment: undefined, is_active: false },
    });
  });
});
