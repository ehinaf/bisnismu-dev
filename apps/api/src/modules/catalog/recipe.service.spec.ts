import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { RecipeService } from "./recipe.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("RecipeService", () => {
  let service: RecipeService;
  let prisma: any;
  let tx: any;

  beforeEach(() => {
    tx = {
      recipe: { findMany: jest.fn().mockResolvedValue([]), deleteMany: jest.fn().mockResolvedValue({ count: 0 }), createMany: jest.fn().mockResolvedValue({ count: 1 }) },
      bundleComponent: { findMany: jest.fn().mockResolvedValue([]), deleteMany: jest.fn().mockResolvedValue({ count: 0 }), createMany: jest.fn().mockResolvedValue({ count: 1 }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma = {
      item: {
        // Query berfilter OR = pencarian bahan yang tidak layak (default: tidak ada).
        findFirst: jest.fn(({ where }) => Promise.resolve(where.OR ? null : { id: "target", item_type: "product" })),
        findMany: jest.fn().mockResolvedValue([{ id: "ingredient" }]),
      },
      itemVariant: { findFirst: jest.fn().mockResolvedValue({ id: "variant" }) },
      recipe: { findMany: jest.fn().mockResolvedValue([]) },
      bundleComponent: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    service = new RecipeService(prisma as PrismaService);
  });

  it("mengganti resep atomik, mengubah kuantitas ke Decimal, dan menulis audit", async () => {
    await service.setRecipe("biz", "target", {
      lines: [{ ingredient_item_id: "ingredient", quantity_used: 1.25 }],
    }, "user");

    expect(tx.recipe.deleteMany).toHaveBeenCalledWith({ where: { item_id: "target" } });
    expect(tx.recipe.createMany).toHaveBeenCalledWith({
      data: [{ item_id: "target", ingredient_item_id: "ingredient", variant_id: null, quantity_used: new Prisma.Decimal("1.25") }],
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ business_id: "biz", user_id: "user", action: "set_item_recipe" }),
    }));
  });

  it("menolak komponen yang tidak ditemukan di tenant", async () => {
    prisma.item.findMany.mockResolvedValue([]);

    await expect(service.setRecipe("biz", "target", {
      lines: [{ ingredient_item_id: "foreign-item", quantity_used: 1 }],
    }, "user")).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("menolak resep yang mereferensikan item itu sendiri", async () => {
    await expect(service.setRecipe("biz", "target", {
      lines: [{ ingredient_item_id: "target", quantity_used: 1 }],
    }, "user")).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("menolak bahan yang stoknya tidak dilacak atau punya varian", async () => {
    prisma.item.findFirst.mockImplementation(({ where }: { where: { OR?: unknown } }) =>
      Promise.resolve(where.OR ? { name: "Jasa Seduh" } : { id: "target", item_type: "product" }),
    );

    await expect(service.setRecipe("biz", "target", {
      lines: [{ ingredient_item_id: "ingredient", quantity_used: 1 }],
    }, "user")).rejects.toThrow('Bahan "Jasa Seduh" harus produk berstok tanpa varian');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("menolak resep pada item bundle", async () => {
    prisma.item.findFirst.mockResolvedValue({ id: "target", item_type: "bundle" });

    await expect(service.setRecipe("biz", "target", { lines: [] }, "user")).rejects.toThrow(BadRequestException);
  });

  it("menolak bundle yang bukan item bertipe bundle", async () => {
    await expect(service.setBundleComponents("biz", "target", { components: [] }, "user")).rejects.toThrow(BadRequestException);
  });

  it("menolak varian yang tidak terkait ke item komponen", async () => {
    prisma.itemVariant.findFirst.mockResolvedValue(null);

    await expect(service.setRecipe("biz", "target", {
      lines: [{ ingredient_item_id: "ingredient", variant_id: "foreign-variant", quantity_used: 1 }],
    }, "user")).rejects.toThrow(NotFoundException);
  });
});
