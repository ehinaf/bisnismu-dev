import { Test } from "@nestjs/testing";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { ItemModifierGroupService } from "./item-modifier-group.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("ItemModifierGroupService", () => {
  let service: ItemModifierGroupService;
  let prisma: {
    item: { findFirst: jest.Mock; findMany: jest.Mock };
    modifierGroup: { findFirst: jest.Mock };
    itemModifierGroup: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      delete: jest.Mock;
      deleteMany: jest.Mock;
      createMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      item: { findFirst: jest.fn().mockResolvedValue({ id: "item-1", business_id: "biz-1" }), findMany: jest.fn() },
      modifierGroup: { findFirst: jest.fn().mockResolvedValue({ id: "grp-1", business_id: "biz-1" }) },
      itemModifierGroup: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        deleteMany: jest.fn().mockReturnValue("deleteMany-op"),
        createMany: jest.fn().mockReturnValue("createMany-op"),
      },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [ItemModifierGroupService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(ItemModifierGroupService);
  });

  describe("attach", () => {
    it("menolak jika item bukan milik business", async () => {
      prisma.item.findFirst.mockResolvedValue(null);
      await expect(service.attach("biz-1", "item-x", "grp-1")).rejects.toThrow(NotFoundException);
    });

    it("menolak jika grup modifier bukan milik business", async () => {
      prisma.modifierGroup.findFirst.mockResolvedValue(null);
      await expect(service.attach("biz-1", "item-1", "grp-x")).rejects.toThrow(NotFoundException);
    });

    it("menolak jika grup sudah terpasang sebelumnya", async () => {
      prisma.itemModifierGroup.findUnique.mockResolvedValue({ item_id: "item-1", modifier_group_id: "grp-1" });
      await expect(service.attach("biz-1", "item-1", "grp-1")).rejects.toThrow(ConflictException);
    });

    it("memasang grup modifier ke item", async () => {
      prisma.itemModifierGroup.findUnique.mockResolvedValue(null);
      prisma.itemModifierGroup.create.mockResolvedValue({});

      await service.attach("biz-1", "item-1", "grp-1");

      expect(prisma.itemModifierGroup.create).toHaveBeenCalledWith({
        data: { item_id: "item-1", modifier_group_id: "grp-1" },
      });
    });
  });

  describe("detach", () => {
    it("menolak jika grup belum terpasang", async () => {
      prisma.itemModifierGroup.findUnique.mockResolvedValue(null);
      await expect(service.detach("biz-1", "item-1", "grp-1")).rejects.toThrow(NotFoundException);
    });

    it("melepas grup modifier dari item", async () => {
      prisma.itemModifierGroup.findUnique.mockResolvedValue({ item_id: "item-1", modifier_group_id: "grp-1" });
      prisma.itemModifierGroup.delete.mockResolvedValue({});

      await service.detach("biz-1", "item-1", "grp-1");

      expect(prisma.itemModifierGroup.delete).toHaveBeenCalledWith({
        where: { item_id_modifier_group_id: { item_id: "item-1", modifier_group_id: "grp-1" } },
      });
    });
  });

  describe("setItemsForGroup", () => {
    it("mengganti daftar produk pemakai grup dalam satu transaksi, hanya produk aktif bisnis ini", async () => {
      prisma.item.findMany.mockResolvedValue([{ id: "item-1" }, { id: "item-2" }]);

      await expect(service.setItemsForGroup("biz-1", "grp-1", ["item-1", "item-2"])).resolves.toEqual({ item_ids: ["item-1", "item-2"] });

      expect(prisma.item.findMany).toHaveBeenCalledWith({
        where: { id: { in: ["item-1", "item-2"] }, business_id: "biz-1", deleted_at: null, is_active: true },
        select: { id: true },
      });
      expect(prisma.itemModifierGroup.deleteMany).toHaveBeenCalledWith({
        where: {
          modifier_group_id: "grp-1",
          item_id: { notIn: ["item-1", "item-2"] },
          item: { business_id: "biz-1", deleted_at: null, is_active: true },
        },
      });
      expect(prisma.itemModifierGroup.createMany).toHaveBeenCalledWith({
        data: [
          { item_id: "item-1", modifier_group_id: "grp-1" },
          { item_id: "item-2", modifier_group_id: "grp-1" },
        ],
        skipDuplicates: true,
      });
      expect(prisma.$transaction).toHaveBeenCalledWith(["deleteMany-op", "createMany-op"]);
    });

    it("menolak produk milik bisnis lain / nonaktif tanpa mengubah apa pun", async () => {
      prisma.item.findMany.mockResolvedValue([{ id: "item-1" }]);

      await expect(service.setItemsForGroup("biz-1", "grp-1", ["item-1", "item-lain"])).rejects.toThrow(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("menolak grup milik bisnis lain", async () => {
      prisma.modifierGroup.findFirst.mockResolvedValue(null);
      await expect(service.setItemsForGroup("biz-1", "grp-x", [])).rejects.toThrow(NotFoundException);
    });
  });
});
