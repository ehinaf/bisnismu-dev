import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { StockTransferService } from "./stock-transfer.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("StockTransferService", () => {
  let service: StockTransferService;
  let prisma: any;
  let tx: any;

  beforeEach(() => {
    tx = {
      stockTransfer: {
        create: jest.fn().mockResolvedValue({ id: "transfer-1", transfer_number: "TRF-1" }),
        update: jest.fn().mockResolvedValue({}),
        findFirstOrThrow: jest.fn().mockResolvedValue({ id: "transfer-1", status: "sent" }),
      },
      stockTransferItem: { findMany: jest.fn().mockResolvedValue([{ item_id: "item-1", variant_id: null, quantity: new Prisma.Decimal(2) }]) },
      inventory: { update: jest.fn().mockResolvedValue({}) },
      stockMovement: { create: jest.fn().mockResolvedValue({}), findMany: jest.fn().mockResolvedValue([{ unit_cost: new Prisma.Decimal(16), inventory: { item_id: "item-1", variant_id: null } }]) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn(),
    };
    prisma = {
      outlet: { findFirst: jest.fn().mockResolvedValue({ id: "outlet-1" }) },
      item: { findMany: jest.fn().mockResolvedValue([{ id: "item-1", track_stock: true }]), findFirst: jest.fn().mockResolvedValue({ id: "item-1" }) },
      itemVariant: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue({ id: "variant-1" }) },
      stockTransfer: { findMany: jest.fn().mockResolvedValue([]) },
      outletItemPrice: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    service = new StockTransferService(prisma as PrismaService);
  });

  it("menolak transfer ke outlet yang sama", async () => {
    await expect(service.create("biz", { userId: "user", ip: "127.0.0.1" }, {
      from_outlet_id: "outlet-1", to_outlet_id: "outlet-1", items: [{ item_id: "item-1", quantity: 1 }],
    })).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("menolak item dari tenant lain", async () => {
    prisma.item.findMany.mockResolvedValue([]);

    await expect(service.create("biz", { userId: "user", ip: "127.0.0.1" }, {
      from_outlet_id: "source", to_outlet_id: "target", items: [{ item_id: "foreign", quantity: 1 }],
    })).rejects.toThrow(BadRequestException);
  });

  it("mengurangi stok sumber dengan row lock dan mencatat movement saat dikirim", async () => {
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: "transfer-1", status: "draft", from_outlet_id: "source", to_outlet_id: "target", transfer_number: "TRF-1" }])
      .mockResolvedValueOnce([{ id: "inventory-1", quantity_on_hand: new Prisma.Decimal(5), avg_cost: new Prisma.Decimal(10) }]);

    await service.send("biz", "transfer-1", { userId: "user", ip: "127.0.0.1" });

    expect(tx.inventory.update).toHaveBeenCalledWith({ where: { id: "inventory-1" }, data: { quantity_on_hand: new Prisma.Decimal(3) } });
    expect(tx.stockMovement.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ movement_type: "transfer_out", quantity: new Prisma.Decimal(-2), reference_id: "transfer-1" }) }));
    expect(tx.stockTransfer.update).toHaveBeenCalledWith({ where: { id: "transfer-1" }, data: { status: "sent" } });
  });

  it("menolak pengiriman yang melebihi stok", async () => {
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: "transfer-1", status: "draft", from_outlet_id: "source", to_outlet_id: "target", transfer_number: "TRF-1" }])
      .mockResolvedValueOnce([{ id: "inventory-1", quantity_on_hand: new Prisma.Decimal(1), avg_cost: new Prisma.Decimal(10) }]);

    await expect(service.send("biz", "transfer-1", { userId: "user", ip: "127.0.0.1" })).rejects.toThrow(ConflictException);
    expect(tx.inventory.update).not.toHaveBeenCalled();
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });

  it("menambahkan stok tujuan ketika transfer diterima", async () => {
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: "transfer-1", status: "sent", from_outlet_id: "source", to_outlet_id: "target", transfer_number: "TRF-1" }])
      .mockResolvedValueOnce([{ id: "inventory-2", quantity_on_hand: new Prisma.Decimal(4), avg_cost: new Prisma.Decimal(10) }]);

    await service.receive("biz", "transfer-1", { userId: "user", ip: "127.0.0.1" });

    expect(tx.inventory.update).toHaveBeenCalledWith({ where: { id: "inventory-2" }, data: { quantity_on_hand: new Prisma.Decimal(6), avg_cost: new Prisma.Decimal(12) } });
    expect(tx.stockMovement.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ movement_type: "transfer_in", quantity: new Prisma.Decimal(2) }) }));
    expect(tx.stockTransfer.update).toHaveBeenCalledWith({ where: { id: "transfer-1" }, data: { status: "received", received_at: expect.any(Date) } });
  });

  it("membatalkan transfer terkirim mengembalikan stok ke outlet asal", async () => {
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: "transfer-1", status: "sent", from_outlet_id: "source", to_outlet_id: "target", transfer_number: "TRF-1" }])
      .mockResolvedValueOnce([{ id: "inventory-1", quantity_on_hand: new Prisma.Decimal(0), avg_cost: new Prisma.Decimal(10) }]);

    await service.cancel("biz", "transfer-1", { userId: "user", ip: "127.0.0.1" });

    expect(tx.$queryRaw.mock.calls[1]).toContain("source");
    expect(tx.inventory.update).toHaveBeenCalledWith({ where: { id: "inventory-1" }, data: { quantity_on_hand: new Prisma.Decimal(2), avg_cost: new Prisma.Decimal(16) } });
    expect(tx.stockTransfer.update).toHaveBeenCalledWith({ where: { id: "transfer-1" }, data: { status: "cancelled" } });
  });

  it("menolak penerimaan berulang", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "transfer-1", status: "received", from_outlet_id: "source", to_outlet_id: "target", transfer_number: "TRF-1" }]);

    await expect(service.receive("biz", "transfer-1", { userId: "user", ip: "127.0.0.1" })).rejects.toThrow(ConflictException);
    expect(tx.inventory.update).not.toHaveBeenCalled();
  });

  it("memastikan query lock membatasi business_id", async () => {
    tx.$queryRaw.mockResolvedValueOnce([]);

    await expect(service.send("biz", "foreign-transfer", { userId: "user", ip: "127.0.0.1" })).rejects.toThrow(NotFoundException);
    expect(tx.stockTransferItem.findMany).not.toHaveBeenCalled();
  });
});
