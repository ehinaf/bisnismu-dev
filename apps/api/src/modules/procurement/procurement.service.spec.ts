import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { ProcurementService } from "./procurement.service";
import { PrismaService } from "../../prisma/prisma.service";
import { CashdrawerService } from "../cashdrawer/cashdrawer.service";

describe("ProcurementService", () => {
  let service: ProcurementService;
  let prisma: any;
  let tx: any;
  let cashdrawer: any;
  const actor = { userId: "user-1", ip: "127.0.0.1" };

  beforeEach(() => {
    tx = {
      purchaseOrder: { create: jest.fn().mockResolvedValue({ id: "po-1", po_number: "PO-1", outlet_id: "outlet-1", supplier_id: null }), update: jest.fn().mockResolvedValue({ status: "ordered", due_date: null }), findFirstOrThrow: jest.fn().mockResolvedValue({ id: "po-1", status: "partially_received" }) },
      purchaseOrderItem: {
        findMany: jest.fn().mockResolvedValue([{ id: "line-1", item_id: "item-1", variant_id: null, quantity_ordered: new Prisma.Decimal(10), quantity_received: new Prisma.Decimal(0), unit_cost: new Prisma.Decimal(5) }]),
        update: jest.fn().mockResolvedValue({}),
      },
      inventory: { update: jest.fn().mockResolvedValue({}) },
      stockMovement: { create: jest.fn().mockResolvedValue({}), findMany: jest.fn().mockResolvedValue([]) },
      purchaseOrderPayment: { create: jest.fn().mockResolvedValue({ id: "pay-1" }), findFirst: jest.fn(), update: jest.fn() },
      supplier: { findFirst: jest.fn().mockResolvedValue(null) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn(),
    };
    prisma = {
      supplier: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue({ id: "supplier-1" }), create: jest.fn(), update: jest.fn() },
      purchaseOrder: { count: jest.fn().mockResolvedValue(0), findFirst: jest.fn().mockResolvedValue({ id: "po-1", status: "draft", due_date: null, items: [] }), findMany: jest.fn() },
      outlet: { findFirst: jest.fn().mockResolvedValue({ id: "outlet-1" }) },
      business: { findFirst: jest.fn().mockResolvedValue({ timezone: "Asia/Jakarta" }) },
      item: { findMany: jest.fn().mockResolvedValue([{ id: "item-1", track_stock: true }]) },
      itemVariant: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    cashdrawer = { payPurchase: jest.fn(), refundPurchase: jest.fn().mockResolvedValue(true) };
    service = new ProcurementService(prisma as PrismaService, cashdrawer as CashdrawerService);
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

    expect(tx.purchaseOrder.update).toHaveBeenCalledWith({ where: { id: "po-1" }, data: { status: "ordered", ordered_at: expect.any(Date) } });
  });

  it("menolak transisi order yang diulang", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "po-1", status: "received", outlet_id: "outlet-1", po_number: "PO-1" }]);

    await expect(service.orderPurchaseOrder("biz", actor, "po-1")).rejects.toThrow(ConflictException);
  });

  it("menerima sebagian, update inventory/average cost, dan catat purchase_in", async () => {
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: "po-1", status: "ordered", outlet_id: "outlet-1", po_number: "PO-1", total_amount: new Prisma.Decimal(50), amount_paid: new Prisma.Decimal(0) }])
      .mockResolvedValueOnce([{ id: "inventory-1", quantity_on_hand: new Prisma.Decimal(5), avg_cost: new Prisma.Decimal(4) }]);

    await service.receivePurchaseOrder("biz", actor, "po-1", { items: [{ id: "line-1", quantity: 3 }] });

    expect(tx.inventory.update).toHaveBeenCalledWith({ where: { id: "inventory-1" }, data: { quantity_on_hand: new Prisma.Decimal(8), avg_cost: new Prisma.Decimal("4.38") } });
    expect(tx.purchaseOrderItem.update).toHaveBeenCalledWith({ where: { id: "line-1" }, data: { quantity_received: new Prisma.Decimal(3) } });
    expect(tx.stockMovement.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ movement_type: "purchase_in", quantity: new Prisma.Decimal(3), reference_id: "po-1" }) }));
    expect(tx.purchaseOrder.update).toHaveBeenCalledWith({ where: { id: "po-1" }, data: { status: "partially_received", total_amount: new Prisma.Decimal(50) } });
  });

  it("menolak penerimaan melebihi jumlah yang dipesan", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "po-1", status: "ordered", outlet_id: "outlet-1", po_number: "PO-1" }]);

    await expect(service.receivePurchaseOrder("biz", actor, "po-1", { items: [{ id: "line-1", quantity: 11 }] })).rejects.toThrow(BadRequestException);
    expect(tx.inventory.update).not.toHaveBeenCalled();
  });

  const lockedPo = (patch: Record<string, unknown> = {}) => [
    { id: "po-1", status: "ordered", outlet_id: "outlet-1", po_number: "PO-1", supplier_id: null, total_amount: new Prisma.Decimal(100), amount_paid: new Prisma.Decimal(40), ...patch },
  ];

  it("harga nota berbeda memperbarui HPP baris dan tercatat di audit", async () => {
    tx.$queryRaw
      .mockResolvedValueOnce(lockedPo())
      .mockResolvedValueOnce([{ id: "inventory-1", quantity_on_hand: new Prisma.Decimal(0), avg_cost: new Prisma.Decimal(0) }]);

    await service.receivePurchaseOrder("biz", actor, "po-1", { items: [{ id: "line-1", quantity: 2, unit_cost: 6 }] });

    expect(tx.purchaseOrderItem.update).toHaveBeenCalledWith({ where: { id: "line-1" }, data: { quantity_received: new Prisma.Decimal(2), unit_cost: new Prisma.Decimal(6) } });
    expect(tx.stockMovement.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ unit_cost: new Prisma.Decimal(6) }) }));
    const audit = tx.auditLog.create.mock.calls[0][0].data;
    expect(audit.new_value.cost_changes).toEqual([{ id: "line-1", from: "5", to: "6" }]);
  });

  it("menolak pembayaran melebihi sisa tagihan", async () => {
    tx.$queryRaw.mockResolvedValueOnce(lockedPo());

    await expect(service.payPurchaseOrder("biz", actor, "po-1", { amount: 60.01, method: "transfer" })).rejects.toThrow(/melebihi/);
    expect(tx.purchaseOrderPayment.create).not.toHaveBeenCalled();
  });

  it("bayar tunai dari laci mencatat kas keluar di outlet PO", async () => {
    tx.$queryRaw.mockResolvedValueOnce(lockedPo());

    await service.payPurchaseOrder("biz", actor, "po-1", { amount: 60, method: "cash", paid_from_drawer: true });

    expect(tx.purchaseOrder.update).toHaveBeenCalledWith({ where: { id: "po-1" }, data: { amount_paid: new Prisma.Decimal(100) } });
    expect(cashdrawer.payPurchase).toHaveBeenCalledWith(tx, expect.objectContaining({ outlet_id: "outlet-1", purchase_payment_id: "pay-1", amount: new Prisma.Decimal(60) }));
  });

  it("hanya tunai yang boleh diambil dari laci", async () => {
    await expect(service.payPurchaseOrder("biz", actor, "po-1", { amount: 10, method: "transfer", paid_from_drawer: true })).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("batal pembayaran mengurangi amount_paid dan mengembalikan kas laci", async () => {
    tx.$queryRaw.mockResolvedValueOnce(lockedPo());
    tx.purchaseOrderPayment.findFirst.mockResolvedValue({ id: "pay-1", amount: new Prisma.Decimal(40), method: "cash", paid_at: new Date(), paid_from_drawer: true });

    await service.cancelPurchasePayment("biz", actor, "po-1", "pay-1", { reason: "Salah input" });

    expect(tx.purchaseOrderPayment.update).toHaveBeenCalledWith({ where: { id: "pay-1" }, data: { deleted_at: expect.any(Date), cancel_reason: "Salah input" } });
    expect(tx.purchaseOrder.update).toHaveBeenCalledWith({ where: { id: "po-1" }, data: { amount_paid: new Prisma.Decimal(0) } });
    expect(cashdrawer.refundPurchase).toHaveBeenCalled();
  });

  it("menolak membatalkan PO yang sudah dibayar", async () => {
    tx.$queryRaw.mockResolvedValueOnce(lockedPo());

    await expect(service.cancelPurchaseOrder("biz", actor, "po-1")).rejects.toThrow(/dibayar/);
  });

  it("hanya PO draft yang bisa diubah", async () => {
    tx.$queryRaw.mockResolvedValueOnce(lockedPo());

    await expect(service.updatePurchaseOrder("biz", actor, "po-1", { notes: "x" })).rejects.toThrow(ConflictException);
  });

  it("tutup PO hanya untuk yang diterima sebagian", async () => {
    tx.$queryRaw.mockResolvedValueOnce(lockedPo({ status: "ordered" }));

    await expect(service.closePurchaseOrder("biz", actor, "po-1", { reason: "Habis" })).rejects.toThrow(ConflictException);
  });

  it("nomor PO memakai tanggal zona waktu usaha", async () => {
    jest.useFakeTimers({ now: new Date("2026-12-01T20:30:00.000Z"), doNotFake: ["nextTick", "setImmediate"] });
    try {
      // 20.30 UTC tanggal 1 = 03.30 WIB tanggal 2.
      await service.createPurchaseOrder("biz", actor, { outlet_id: "outlet-1", items: [{ item_id: "item-1", quantity_ordered: 1, unit_cost: 1 }] });
      expect(tx.purchaseOrder.create.mock.calls[0][0].data.po_number).toMatch(/^PO-20261202-/);
    } finally {
      jest.useRealTimers();
    }
  });

  it("tanggal pembayaran tidak boleh di masa depan, dan dari laci hanya hari ini", async () => {
    await expect(service.payPurchaseOrder("biz", actor, "po-1", { amount: 10, method: "transfer", paid_on: "2999-01-01" })).rejects.toThrow(/setelah hari ini/);
    await expect(service.payPurchaseOrder("biz", actor, "po-1", { amount: 10, method: "cash", paid_from_drawer: true, paid_on: "2026-01-05" })).rejects.toThrow(/hari ini/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("pembayaran bertanggal lampau dicatat pukul 12.00 waktu usaha", async () => {
    tx.$queryRaw.mockResolvedValueOnce(lockedPo());

    await service.payPurchaseOrder("biz", actor, "po-1", { amount: 10, method: "transfer", paid_on: "2026-01-05" });

    expect(tx.purchaseOrderPayment.create.mock.calls[0][0].data.paid_at.toISOString()).toBe("2026-01-05T05:00:00.000Z");
  });

  it("PO dengan sisa tagihan nol dianggap lunas (Decimal 0 bukan positif)", async () => {
    tx.$queryRaw.mockResolvedValueOnce(lockedPo({ amount_paid: new Prisma.Decimal(100) }));

    await expect(service.payPurchaseOrder("biz", actor, "po-1", { amount: 1, method: "transfer" })).rejects.toThrow(/sudah lunas/);
  });
});
