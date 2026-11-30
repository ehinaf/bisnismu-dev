import { Test } from "@nestjs/testing";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { InventoryService } from "./inventory.service";
import { PrismaService } from "../../prisma/prisma.service";

function buildMockTx(overrides: Record<string, unknown> = {}) {
  const base = {
    outlet: { findFirst: jest.fn().mockResolvedValue({ id: "outlet-1", business_id: "biz-1" }) },
    item: { findFirst: jest.fn().mockResolvedValue({ id: "item-1", business_id: "biz-1", name: "Beras" }) },
    inventory: {
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: "inv-1", ...data })),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ id: "inv-1", quantity_on_hand: new Prisma.Decimal(20) }),
    },
    stockMovement: { create: jest.fn().mockResolvedValue({}), findFirst: jest.fn().mockResolvedValue(null) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $queryRaw: jest.fn().mockResolvedValue([{ id: "inv-1", quantity_on_hand: new Prisma.Decimal(20) }]),
  };
  return { ...base, ...overrides } as any;
}

describe("InventoryService", () => {
  let service: InventoryService;
  let prisma: {
    $transaction: jest.Mock;
    outlet: { findFirst: jest.Mock };
    inventory: { findMany: jest.Mock; findFirst: jest.Mock; update: jest.Mock };
  };

  beforeEach(async () => {
    prisma = {
      $transaction: jest.fn(),
      outlet: { findFirst: jest.fn().mockResolvedValue({ id: "outlet-1", business_id: "biz-1" }) },
      inventory: { findMany: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [InventoryService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(InventoryService);
  });

  async function runAdjust(mockTx: ReturnType<typeof buildMockTx>, dto: Parameters<InventoryService["adjust"]>[2]) {
    prisma.$transaction.mockImplementation((fn: any) => fn(mockTx));
    return service.adjust("biz-1", "user-1", dto, "10.0.0.7");
  }

  it("menolak jika outlet bukan milik business", async () => {
    const mockTx = buildMockTx({ outlet: { findFirst: jest.fn().mockResolvedValue(null) } });
    await expect(
      runAdjust(mockTx, { outlet_id: "outlet-x", item_id: "item-1", new_quantity: 10, reason: "koreksi" }),
    ).rejects.toThrow(NotFoundException);
  });

  it("menolak jika baris inventory belum terdaftar", async () => {
    const mockTx = buildMockTx({ $queryRaw: jest.fn().mockResolvedValue([]) });
    await expect(
      runAdjust(mockTx, { outlet_id: "outlet-1", item_id: "item-1", new_quantity: 10, reason: "koreksi" }),
    ).rejects.toThrow(NotFoundException);
  });

  it("menghitung delta positif dengan benar dan mencatat stock_movement", async () => {
    const mockTx = buildMockTx();
    await runAdjust(mockTx, { outlet_id: "outlet-1", item_id: "item-1", new_quantity: 35, reason: "stok opname" });

    expect(mockTx.inventory.update).toHaveBeenCalledWith({
      where: { id: "inv-1" },
      data: { quantity_on_hand: expect.objectContaining({}) },
    });
    const movementArgs = mockTx.stockMovement.create.mock.calls[0][0].data;
    expect((movementArgs.quantity as Prisma.Decimal).toNumber()).toBe(15); // 35 - 20
    expect(movementArgs.movement_type).toBe("adjustment");
    expect(movementArgs.notes).toBe("stok opname");
  });

  it("mencatat audit adjust_stock (stok lama → baru, alasan, IP) di transaksi yang sama", async () => {
    const mockTx = buildMockTx();
    await runAdjust(mockTx, { outlet_id: "outlet-1", item_id: "item-1", new_quantity: 35, reason: "stok opname" });

    expect(mockTx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        business_id: "biz-1",
        user_id: "user-1",
        action: "adjust_stock",
        entity_type: "inventory",
        entity_id: "inv-1",
        old_value: { quantity_on_hand: "20" },
        new_value: { quantity_on_hand: "35", reason: "stok opname" },
        ip_address: "10.0.0.7",
      }),
    });
  });

  it("menghitung delta negatif dengan benar (koreksi turun)", async () => {
    const mockTx = buildMockTx();
    await runAdjust(mockTx, { outlet_id: "outlet-1", item_id: "item-1", new_quantity: 5, reason: "barang rusak" });

    const movementArgs = mockTx.stockMovement.create.mock.calls[0][0].data;
    expect((movementArgs.quantity as Prisma.Decimal).toNumber()).toBe(-15); // 5 - 20
  });

  it("tidak mencatat stock_movement jika quantity tidak berubah", async () => {
    const mockTx = buildMockTx();
    await runAdjust(mockTx, { outlet_id: "outlet-1", item_id: "item-1", new_quantity: 20, reason: "cek rutin" });

    expect(mockTx.stockMovement.create).not.toHaveBeenCalled();
    expect(mockTx.auditLog.create).not.toHaveBeenCalled();
    expect(mockTx.inventory.update).toHaveBeenCalled();
  });

  it("delta: barang masuk dihitung dari stok terkunci di server, bukan dari angka di browser", async () => {
    const mockTx = buildMockTx();
    await runAdjust(mockTx, { outlet_id: "outlet-1", item_id: "item-1", delta: 12.5, reason: "Barang masuk" });
    const data = mockTx.inventory.update.mock.calls[0][0].data;
    expect(data.quantity_on_hand.toString()).toBe("32.5");
    expect(mockTx.stockMovement.create.mock.calls[0][0].data.quantity.toString()).toBe("12.5");
  });

  it("delta negatif melebihi stok → ditolak, tidak ada perubahan", async () => {
    const mockTx = buildMockTx();
    await expect(
      runAdjust(mockTx, { outlet_id: "outlet-1", item_id: "item-1", delta: -21, reason: "Rusak" }),
    ).rejects.toThrow(BadRequestException);
    expect(mockTx.inventory.update).not.toHaveBeenCalled();
  });

  it("harus tepat salah satu: new_quantity atau delta", async () => {
    const mockTx = buildMockTx();
    await expect(
      runAdjust(mockTx, { outlet_id: "outlet-1", item_id: "item-1", new_quantity: 5, delta: 1, reason: "x" }),
    ).rejects.toThrow(BadRequestException);
    await expect(runAdjust(mockTx, { outlet_id: "outlet-1", item_id: "item-1", reason: "x" })).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("waste: barang rusak dicatat sebagai pergerakan waste dan tertulis di audit", async () => {
    const mockTx = buildMockTx();
    await runAdjust(mockTx, {
      outlet_id: "outlet-1",
      item_id: "item-1",
      delta: -2,
      reason: "Rusak",
      movement_type: "waste",
    });
    expect(mockTx.stockMovement.create.mock.calls[0][0].data.movement_type).toBe("waste");
    expect(mockTx.auditLog.create.mock.calls[0][0].data.new_value).toEqual({
      quantity_on_hand: "18",
      reason: "Rusak",
      movement_type: "waste",
    });
  });

  it("waste ditolak untuk penambahan stok atau hitung ulang", async () => {
    const base = { outlet_id: "outlet-1", item_id: "item-1", reason: "Rusak", movement_type: "waste" as const };
    await expect(runAdjust(buildMockTx(), { ...base, delta: 2 })).rejects.toThrow(BadRequestException);
    await expect(runAdjust(buildMockTx(), { ...base, new_quantity: 5 })).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("client_ref disimpan di pergerakan stok", async () => {
    const mockTx = buildMockTx();
    await runAdjust(mockTx, { outlet_id: "outlet-1", item_id: "item-1", delta: 3, reason: "x", client_ref: "ref-1" });
    expect(mockTx.stockMovement.findFirst).toHaveBeenCalledWith({
      where: { inventory_id: "inv-1", client_ref: "ref-1" },
      select: { id: true },
    });
    expect(mockTx.stockMovement.create.mock.calls[0][0].data.client_ref).toBe("ref-1");
  });

  it("client_ref yang sudah tercatat → stok dikembalikan apa adanya, tidak diterapkan lagi", async () => {
    const mockTx = buildMockTx({
      stockMovement: { create: jest.fn(), findFirst: jest.fn().mockResolvedValue({ id: "mov-1" }) },
    });
    const result = await runAdjust(mockTx, {
      outlet_id: "outlet-1",
      item_id: "item-1",
      delta: 3,
      reason: "x",
      client_ref: "ref-1",
    });
    expect(result.quantity_on_hand.toString()).toBe("20");
    expect(mockTx.inventory.update).not.toHaveBeenCalled();
    expect(mockTx.stockMovement.create).not.toHaveBeenCalled();
    expect(mockTx.auditLog.create).not.toHaveBeenCalled();
  });

  describe("halaman Stok", () => {
    const row = (over: Record<string, unknown>) => ({
      id: "inv",
      item_id: "item-1",
      variant_id: null,
      quantity_on_hand: new Prisma.Decimal(5),
      reorder_level: new Prisma.Decimal(0),
      updated_at: new Date(),
      item: { name: "Kopi", sku: null, unit: null, _count: { variants: 0 } },
      variant: null,
      ...over,
    });

    it("list() hanya item bisnis ini yang melacak stok & belum dihapus; baris induk item bervarian disembunyikan", async () => {
      prisma.inventory.findMany.mockResolvedValue([
        row({ id: "biasa" }),
        row({ id: "induk-kaos", item_id: "kaos", item: { name: "Kaos", sku: null, unit: null, _count: { variants: 2 } } }),
        row({
          id: "kaos-m",
          item_id: "kaos",
          variant_id: "v-m",
          variant: { name: "M" },
          item: { name: "Kaos", sku: null, unit: null, _count: { variants: 2 } },
        }),
      ]);
      const result = await service.list("biz-1", "outlet-1");

      expect(prisma.inventory.findMany.mock.calls[0][0].where).toEqual({
        outlet_id: "outlet-1",
        item: { business_id: "biz-1", track_stock: true, deleted_at: null },
        OR: [{ variant_id: null }, { variant: { deleted_at: null } }],
      });
      expect(result.map((r) => r.id)).toEqual(["biasa", "kaos-m"]);
      expect(result[1]).toMatchObject({ item_name: "Kaos", variant_name: "M" });
    });

    it("lowStock() = stok ≤ batas minimum, termasuk yang habis", async () => {
      prisma.inventory.findMany.mockResolvedValue([
        row({ id: "aman", quantity_on_hand: new Prisma.Decimal(10), reorder_level: new Prisma.Decimal(5) }),
        row({ id: "menipis", quantity_on_hand: new Prisma.Decimal(5), reorder_level: new Prisma.Decimal(5) }),
        row({ id: "habis", quantity_on_hand: new Prisma.Decimal(0), reorder_level: new Prisma.Decimal(0) }),
      ]);
      const result = await service.lowStock("biz-1", "outlet-1");
      expect(result.map((r) => r.id)).toEqual(["menipis", "habis"]);
    });

    it("updateReorderLevel() menyimpan Decimal pada baris milik bisnis ini", async () => {
      prisma.inventory.findFirst.mockResolvedValue({ id: "inv-9" });
      await service.updateReorderLevel("biz-1", { outlet_id: "outlet-1", item_id: "item-1", reorder_level: 2.5 });

      expect(prisma.inventory.findFirst.mock.calls[0][0].where).toEqual({
        outlet_id: "outlet-1",
        item_id: "item-1",
        variant_id: null,
        item: { business_id: "biz-1", deleted_at: null },
      });
      const data = prisma.inventory.update.mock.calls[0][0].data;
      expect(data.reorder_level).toBeInstanceOf(Prisma.Decimal);
      expect(data.reorder_level.toString()).toBe("2.5");
    });

    it("updateReorderLevel() menolak baris yang tidak ada / milik bisnis lain", async () => {
      prisma.inventory.findFirst.mockResolvedValue(null);
      await expect(
        service.updateReorderLevel("biz-1", { outlet_id: "outlet-1", item_id: "item-x", reorder_level: 1 }),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.inventory.update).not.toHaveBeenCalled();
    });
  });

  describe("movementHistory", () => {
    function stubHistory() {
      const stockMovement = {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(120),
        groupBy: jest.fn().mockResolvedValue([{ created_by: "user-1" }, { created_by: null }]),
      };
      const business = { findUnique: jest.fn().mockResolvedValue({ timezone: "Asia/Jakarta" }) };
      const user = { findMany: jest.fn().mockResolvedValue([{ id: "user-1", name: "Ani" }]) };
      Object.assign(prisma, { stockMovement, business, user });
      return { stockMovement, user };
    }

    it("membatasi ke outlet & business, memakai batas hari zona usaha, dan memaginasi", async () => {
      const { stockMovement, user } = stubHistory();
      const result = await service.movementHistory("biz-1", {
        outlet_id: "outlet-1",
        from: "2026-11-01",
        to: "2026-11-02",
        q: "kopi large",
        user_id: "user-1",
        page: 3,
        page_size: 25,
      });

      const args = stockMovement.findMany.mock.calls[0][0];
      expect(args.where.inventory.outlet_id).toBe("outlet-1");
      expect(args.where.inventory.item).toEqual({ business_id: "biz-1" });
      expect(args.where.inventory.AND).toHaveLength(2);
      // 00.00 WIB 1 Nov sampai sebelum 00.00 WIB 3 Nov.
      expect(args.where.created_at).toEqual({
        gte: new Date("2026-10-31T17:00:00.000Z"),
        lt: new Date("2026-11-02T17:00:00.000Z"),
      });
      expect(args.where.created_by).toBe("user-1");
      expect(args).toMatchObject({ skip: 50, take: 25 });
      // Pilihan petugas tidak ikut tersaring oleh petugas yang sedang dipilih.
      expect(stockMovement.groupBy.mock.calls[0][0].where.created_by).toBeUndefined();
      expect(user.findMany.mock.calls[0][0].where).toEqual({ id: { in: ["user-1"] }, business_id: "biz-1" });
      expect(result).toMatchObject({ total: 120, page: 3, page_size: 25, actors: [{ id: "user-1", name: "Ani" }] });
    });

    it("menolak outlet milik tenant lain", async () => {
      const { stockMovement } = stubHistory();
      prisma.outlet.findFirst.mockResolvedValue(null);

      await expect(service.movementHistory("biz-1", { outlet_id: "outlet-x" })).rejects.toThrow(NotFoundException);
      expect(stockMovement.findMany).not.toHaveBeenCalled();
    });
  });

  describe("adjustBatch", () => {
    const dto = {
      outlet_id: "outlet-1",
      reason: "Stok awal",
      client_ref: "ref-1",
      lines: [
        { item_id: "item-2", delta: -5 },
        { item_id: "item-1", delta: 4 },
      ],
    };

    function batchTx(stock: number[] = [20, 20]) {
      return buildMockTx({
        item: {
          findMany: jest.fn().mockResolvedValue([
            { id: "item-1", name: "Beras", variants: [] },
            { id: "item-2", name: "Gula", variants: [] },
          ]),
        },
        $queryRaw: jest
          .fn()
          .mockResolvedValueOnce([{ id: "inv-1", quantity_on_hand: new Prisma.Decimal(stock[0]) }])
          .mockResolvedValueOnce([{ id: "inv-2", quantity_on_hand: new Prisma.Decimal(stock[1]) }]),
      });
    }

    function run(mockTx: ReturnType<typeof buildMockTx>, input: Parameters<InventoryService["adjustBatch"]>[2] = dto) {
      prisma.$transaction.mockImplementation((fn: any) => fn(mockTx));
      return service.adjustBatch("biz-1", "user-1", input, "10.0.0.7");
    }

    it("mengunci berurutan lalu mencatat pergerakan & audit per barang", async () => {
      const mockTx = batchTx();
      await expect(run(mockTx)).resolves.toEqual({ adjusted: 2, replayed: false });

      expect(mockTx.item.findMany.mock.calls[0][0].where.business_id).toBe("biz-1");
      // Urutan kunci mengikuti item, bukan urutan kiriman.
      expect(mockTx.$queryRaw.mock.calls.map((c: unknown[]) => c[2])).toEqual(["item-1", "item-2"]);
      const movements = mockTx.stockMovement.create.mock.calls.map((c: any) => c[0].data);
      expect(movements.map((m: any) => [m.inventory_id, m.quantity.toString(), m.client_ref])).toEqual([
        ["inv-1", "4", "ref-1"],
        ["inv-2", "-5", "ref-1"],
      ]);
      expect(mockTx.auditLog.create).toHaveBeenCalledTimes(2);
    });

    it("membatalkan semuanya bila satu barang stoknya kurang", async () => {
      await expect(run(batchTx([20, 3]))).rejects.toThrow('Stok "Gula" tidak cukup');
    });

    it("tidak menerapkan ulang kiriman dengan client_ref yang sama", async () => {
      const mockTx = batchTx();
      mockTx.stockMovement.findFirst.mockResolvedValue({ id: "movement-1" });

      await expect(run(mockTx)).resolves.toEqual({ adjusted: 0, replayed: true });
      expect(mockTx.inventory.update).not.toHaveBeenCalled();
      expect(mockTx.stockMovement.create).not.toHaveBeenCalled();
    });

    it("menolak barang ganda sebelum membuka transaksi", async () => {
      const line = { item_id: "item-1", delta: 1 };
      await expect(run(batchTx(), { ...dto, lines: [line, line] })).rejects.toThrow(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("menolak barang milik tenant lain", async () => {
      const mockTx = batchTx();
      mockTx.item.findMany.mockResolvedValue([]);

      await expect(run(mockTx)).rejects.toThrow(NotFoundException);
      expect(mockTx.inventory.update).not.toHaveBeenCalled();
    });

    it("menolak waste untuk baris yang menambah stok", async () => {
      await expect(run(batchTx(), { ...dto, movement_type: "waste" })).rejects.toThrow(BadRequestException);
    });
  });
});
