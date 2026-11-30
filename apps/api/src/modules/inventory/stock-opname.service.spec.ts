import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { StockOpnameService } from "./stock-opname.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("StockOpnameService", () => {
  let service: StockOpnameService;
  let prisma: any;
  let tx: any;
  const actor = { userId: "user-1", ip: "127.0.0.1" };

  beforeEach(() => {
    tx = {
      inventory: { findMany: jest.fn().mockResolvedValue([{ id: "inventory-1", item_id: "item-1", variant_id: null, quantity_on_hand: new Prisma.Decimal(10), item: { id: "item-1", name: "Item", _count: { variants: 0 } }, variant: null }]), update: jest.fn().mockResolvedValue({}) },
      stockOpname: { create: jest.fn().mockResolvedValue({ id: "opname-1", opname_number: "OPN-1" }), findFirstOrThrow: jest.fn().mockResolvedValue({ id: "opname-1", status: "completed" }), update: jest.fn().mockResolvedValue({}) },
      stockOpnameItem: { findMany: jest.fn().mockResolvedValue([{ id: "count-1", item_id: "item-1", variant_id: null, system_qty: new Prisma.Decimal(10), counted_qty: new Prisma.Decimal(8) }]), update: jest.fn().mockResolvedValue({}) },
      stockMovement: { create: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn(),
    };
    prisma = {
      outlet: { findFirst: jest.fn().mockResolvedValue({ id: "outlet-1" }) },
      stockOpname: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue({ id: "opname-1" }) },
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    service = new StockOpnameService(prisma as PrismaService);
  });

  it("membuat snapshot stok saat ini tanpa menulis kolom generated difference", async () => {
    await service.create("biz", actor, { outlet_id: "outlet-1" });

    const data = tx.stockOpname.create.mock.calls[0][0].data;
    expect(data.items.create).toEqual([{ item_id: "item-1", variant_id: null, system_qty: new Prisma.Decimal(10), counted_qty: new Prisma.Decimal(10) }]);
    expect(data.items.create[0]).not.toHaveProperty("difference");
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "create_stock_opname" }) }));
  });

  it("menolak pembuatan untuk outlet tenant lain", async () => {
    prisma.outlet.findFirst.mockResolvedValue(null);

    await expect(service.create("biz", actor, { outlet_id: "foreign-outlet" })).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  const draft = [{ id: "opname-1", status: "draft", outlet_id: "outlet-1", opname_number: "OPN-1" }];
  const stock = (qty: number) => [{ id: "inventory-1", item_id: "item-1", variant_id: null, quantity_on_hand: new Prisma.Decimal(qty) }];

  it("saat hitungan dimasukkan, stok sistem saat itu menjadi pembanding", async () => {
    tx.$queryRaw.mockResolvedValueOnce(draft).mockResolvedValueOnce(stock(9));

    await service.updateCounts("biz", actor, "opname-1", { items: [{ id: "count-1", counted_qty: 8 }] });

    expect(tx.stockOpnameItem.update).toHaveBeenCalledWith({ where: { id: "count-1" }, data: { system_qty: new Prisma.Decimal(9), counted_qty: new Prisma.Decimal("8"), counted_at: expect.any(Date) } });
    expect(tx.stockOpnameItem.update.mock.calls[0][0].data).not.toHaveProperty("difference");
  });

  it("menolak baris hitungan dari opname lain", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "opname-1", status: "draft", outlet_id: "outlet-1", opname_number: "OPN-1" }]);
    tx.stockOpnameItem.findMany.mockResolvedValueOnce([{ id: "owned-count" }]);

    await expect(service.updateCounts("biz", actor, "opname-1", { items: [{ id: "foreign-count", counted_qty: 8 }] })).rejects.toThrow(BadRequestException);
  });

  it("menyelesaikan opname, mengoreksi stok, dan mencatat movement selisih", async () => {
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: "opname-1", status: "draft", outlet_id: "outlet-1", opname_number: "OPN-1" }])
      .mockResolvedValueOnce([{ id: "inventory-1", item_id: "item-1", variant_id: null, quantity_on_hand: new Prisma.Decimal(10) }]);

    await service.complete("biz", actor, "opname-1");

    expect(tx.inventory.update).toHaveBeenCalledWith({ where: { id: "inventory-1" }, data: { quantity_on_hand: new Prisma.Decimal(8) } });
    expect(tx.stockMovement.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ movement_type: "adjustment", quantity: new Prisma.Decimal(-2), reference_type: "stock_opname", reference_id: "opname-1" }) }));
    expect(tx.stockOpname.update).toHaveBeenCalledWith({ where: { id: "opname-1" }, data: { status: "completed", completed_at: expect.any(Date) } });
  });

  it("penjualan setelah hitungan tidak tertimpa: hanya selisih yang diterapkan", async () => {
    tx.$queryRaw.mockResolvedValueOnce(draft).mockResolvedValueOnce(stock(7)); // terjual 3 sejak dihitung

    await service.complete("biz", actor, "opname-1");

    expect(tx.inventory.update).toHaveBeenCalledWith({ where: { id: "inventory-1" }, data: { quantity_on_hand: new Prisma.Decimal(5) } });
  });

  it("menolak completion bila selisih membuat stok negatif", async () => {
    tx.$queryRaw.mockResolvedValueOnce(draft).mockResolvedValueOnce(stock(1));

    await expect(service.complete("biz", actor, "opname-1")).rejects.toThrow(ConflictException);
    expect(tx.inventory.update).not.toHaveBeenCalled();
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });

  it("menolak completion berulang", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "opname-1", status: "completed", outlet_id: "outlet-1", opname_number: "OPN-1" }]);

    await expect(service.complete("biz", actor, "opname-1")).rejects.toThrow(ConflictException);
    expect(tx.stockOpnameItem.findMany).not.toHaveBeenCalled();
  });
});
