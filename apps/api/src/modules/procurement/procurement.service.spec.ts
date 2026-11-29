import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { ProcurementService } from "./procurement.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("ProcurementService", () => {
  let service: ProcurementService;
  let prisma: any;
  let tx: any;
  const actor = { userId: "user-1", ip: "127.0.0.1" };

  beforeEach(() => {
    tx = {
      purchaseOrder: { create: jest.fn().mockResolvedValue({ id: "po-1", po_number: "PO-1", outlet_id: "outlet-1", supplier_id: null }), update: jest.fn().mockResolvedValue({ status: "ordered", due_date: null }), findFirstOrThrow: jest.fn().mockResolvedValue({ id: "po-1", status: "partially_received" }) },
      purchaseOrderItem: {
        findMany: jest.fn().mockResolvedValue([{ id: "line-1", item_id: "item-1", variant_id: null, quantity_ordered: new Prisma.Decimal(10), quantity_received: new Prisma.Decimal(0), unit_cost: new Prisma.Decimal(5) }]),
        update: jest.fn().mockResolvedValue({}),
      },
      inventory: { update: jest.fn().mockResolvedValue({}) },
      stockMovement: { create: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn(),
    };
    prisma = {
      supplier: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue({ id: "supplier-1" }), create: jest.fn(), update: jest.fn() },
      purchaseOrder: { count: jest.fn().mockResolvedValue(0), findFirst: jest.fn().mockResolvedValue({ id: "po-1", status: "draft", due_date: null, items: [] }), findMany: jest.fn() },
      outlet: { findFirst: jest.fn().mockResolvedValue({ id: "outlet-1" }) },
      item: { findMany: jest.fn().mockResolvedValue([{ id: "item-1", track_stock: true }]) },
      itemVariant: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    service = new ProcurementService(prisma as PrismaService);
  });

  it("menghitung total PO di server menggunakan Decimal", async () => {
    await service.createPurchaseOrder("biz", actor, {
      outlet_id: "outlet-1",
      items: [{ item_id: "item-1", quantity_ordered: 2, unit_cost: 10.25 }],
    });

    const data = tx.purchaseOrder.create.mock.calls[0][0].data;
    expect(data.total_amount).toBeInstanceOf(Prisma.Decimal);
    expect(data.total_amount.toString()).toBe("20.5");
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "create_purchase_order" }) }));
  });

  it("menolak outlet di tenant lain", async () => {
    prisma.outlet.findFirst.mockResolvedValue(null);

    await expect(service.createPurchaseOrder("biz", actor, {
      outlet_id: "foreign-outlet", items: [{ item_id: "item-1", quantity_ordered: 1, unit_cost: 10 }],
    })).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("menolak supplier yang dihapus atau milik bisnis lain", async () => {
    prisma.supplier.findFirst.mockResolvedValue(null);

    await expect(service.updateSupplier("biz", "foreign-supplier", { name: "Supplier" })).rejects.toThrow(NotFoundException);
  });

  it("hanya PO draft dapat dipindahkan ke ordered", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "po-1", status: "draft", outlet_id: "outlet-1", po_number: "PO-1" }]);

    await service.orderPurchaseOrder("biz", actor, "po-1");

    expect(tx.purchaseOrder.update).toHaveBeenCalledWith({ where: { id: "po-1" }, data: { status: "ordered" } });
  });

  it("menolak transisi order yang diulang", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "po-1", status: "received", outlet_id: "outlet-1", po_number: "PO-1" }]);

    await expect(service.orderPurchaseOrder("biz", actor, "po-1")).rejects.toThrow(ConflictException);
  });

  it("menerima sebagian, update inventory/average cost, dan catat purchase_in", async () => {
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: "po-1", status: "ordered", outlet_id: "outlet-1", po_number: "PO-1" }])
      .mockResolvedValueOnce([{ id: "inventory-1", quantity_on_hand: new Prisma.Decimal(5), avg_cost: new Prisma.Decimal(4) }]);

    await service.receivePurchaseOrder("biz", actor, "po-1", { items: [{ id: "line-1", quantity: 3 }] });

    expect(tx.inventory.update).toHaveBeenCalledWith({ where: { id: "inventory-1" }, data: { quantity_on_hand: new Prisma.Decimal(8), avg_cost: new Prisma.Decimal("4.38") } });
    expect(tx.purchaseOrderItem.update).toHaveBeenCalledWith({ where: { id: "line-1" }, data: { quantity_received: new Prisma.Decimal(3) } });
    expect(tx.stockMovement.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ movement_type: "purchase_in", quantity: new Prisma.Decimal(3), reference_id: "po-1" }) }));
    expect(tx.purchaseOrder.update).toHaveBeenCalledWith({ where: { id: "po-1" }, data: { status: "partially_received" } });
  });

  it("menolak penerimaan melebihi jumlah yang dipesan", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "po-1", status: "ordered", outlet_id: "outlet-1", po_number: "PO-1" }]);

    await expect(service.receivePurchaseOrder("biz", actor, "po-1", { items: [{ id: "line-1", quantity: 11 }] })).rejects.toThrow(BadRequestException);
    expect(tx.inventory.update).not.toHaveBeenCalled();
  });
});
