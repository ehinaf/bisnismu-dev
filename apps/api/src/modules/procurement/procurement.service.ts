import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { CreatePurchaseOrderDto } from "./dto/create-purchase-order.dto";
import { CreateSupplierDto } from "./dto/create-supplier.dto";
import { ReceivePurchaseOrderDto, UpdatePurchaseOrderDto } from "./dto/update-purchase-order.dto";
import { UpdateSupplierDto } from "./dto/update-supplier.dto";

interface LockedInventory {
  id: string;
  quantity_on_hand: Prisma.Decimal | string;
  avg_cost: Prisma.Decimal | string;
}

@Injectable()
export class ProcurementService {
  constructor(private readonly prisma: PrismaService) {}

  listSuppliers(businessId: string) {
    return this.prisma.supplier.findMany({ where: { business_id: businessId, deleted_at: null }, orderBy: { name: "asc" } });
  }

  createSupplier(businessId: string, dto: CreateSupplierDto) {
    return this.prisma.supplier.create({ data: { ...dto, business_id: businessId } });
  }

  async updateSupplier(businessId: string, id: string, dto: UpdateSupplierDto) {
    await this.getSupplier(businessId, id);
    return this.prisma.supplier.update({ where: { id }, data: dto });
  }

  async softDeleteSupplier(businessId: string, id: string) {
    await this.getSupplier(businessId, id);
    const activeOrders = await this.prisma.purchaseOrder.count({ where: { business_id: businessId, supplier_id: id, status: { in: ["draft", "ordered", "partially_received"] } } });
    if (activeOrders > 0) throw new ConflictException("Supplier masih memiliki purchase order yang belum selesai");
    return this.prisma.supplier.update({ where: { id }, data: { deleted_at: new Date() } });
  }

  async listPurchaseOrders(businessId: string) {
    return this.prisma.purchaseOrder.findMany({
      where: { business_id: businessId },
      include: { outlet: { select: { id: true, name: true } }, supplier: { select: { id: true, name: true } }, items: { include: { item: { select: { id: true, name: true, unit: { select: { symbol: true } } } }, variant: { select: { id: true, name: true } } } } },
      orderBy: { created_at: "desc" },
      take: 200,
    });
  }

  async createPurchaseOrder(businessId: string, actor: AuditActor, dto: CreatePurchaseOrderDto) {
    await this.assertOutlet(businessId, dto.outlet_id);
    if (dto.supplier_id) await this.getSupplier(businessId, dto.supplier_id);
    await this.assertOrderItems(businessId, dto.items.map((line) => ({ itemId: line.item_id, variantId: line.variant_id })));
    const total = dto.items.reduce((sum, line) => sum.plus(new Prisma.Decimal(String(line.quantity_ordered)).times(String(line.unit_cost))), new Prisma.Decimal(0));
    const userId = actor.userId;

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.create({
        data: {
          business_id: businessId,
          outlet_id: dto.outlet_id,
          supplier_id: dto.supplier_id,
          po_number: `PO-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomUUID().slice(0, 8).toUpperCase()}`,
          total_amount: total,
          due_date: dto.due_date ? new Date(`${dto.due_date}T00:00:00.000Z`) : undefined,
          created_by: userId,
          items: { create: dto.items.map((line) => ({ item_id: line.item_id, variant_id: line.variant_id ?? null, quantity_ordered: new Prisma.Decimal(String(line.quantity_ordered)), unit_cost: new Prisma.Decimal(String(line.unit_cost)) })) },
        },
      });
      await writeAuditLog(tx, { businessId, userId, action: AUDIT_ACTIONS.CREATE_PURCHASE_ORDER, entityType: "purchase_order", entityId: order.id, newValue: { po_number: order.po_number, outlet_id: order.outlet_id, supplier_id: order.supplier_id, total_amount: total.toString(), status: "draft" }, ip: actor.ip });
      return tx.purchaseOrder.findFirstOrThrow({ where: { id: order.id, business_id: businessId }, include: this.orderInclude() });
    });
  }

  async updatePurchaseOrder(businessId: string, actor: AuditActor, id: string, dto: UpdatePurchaseOrderDto) {
    const current = await this.getPurchaseOrder(businessId, id);
    if (current.status !== "draft") throw new ConflictException("Hanya PO draft yang dapat diubah");
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.purchaseOrder.update({ where: { id }, data: { due_date: dto.due_date === undefined ? undefined : dto.due_date ? new Date(`${dto.due_date}T00:00:00.000Z`) : null } });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.UPDATE_PURCHASE_ORDER, entityType: "purchase_order", entityId: id, oldValue: { due_date: current.due_date?.toISOString() ?? null }, newValue: { due_date: updated.due_date?.toISOString() ?? null }, ip: actor.ip });
      return tx.purchaseOrder.findFirstOrThrow({ where: { id, business_id: businessId }, include: this.orderInclude() });
    });
  }

  async orderPurchaseOrder(businessId: string, actor: AuditActor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockPurchaseOrder(tx, businessId, id);
      if (order.status !== "draft") throw new ConflictException("Hanya PO draft yang dapat dipesan");
      await tx.purchaseOrder.update({ where: { id }, data: { status: "ordered" } });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.ORDER_PURCHASE_ORDER, entityType: "purchase_order", entityId: id, oldValue: { status: "draft" }, newValue: { status: "ordered" }, ip: actor.ip });
      return tx.purchaseOrder.findFirstOrThrow({ where: { id, business_id: businessId }, include: this.orderInclude() });
    });
  }

  async cancelPurchaseOrder(businessId: string, actor: AuditActor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockPurchaseOrder(tx, businessId, id);
      if (order.status !== "draft" && order.status !== "ordered") throw new ConflictException("PO ini tidak dapat dibatalkan");
      await tx.purchaseOrder.update({ where: { id }, data: { status: "cancelled" } });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.CANCEL_PURCHASE_ORDER, entityType: "purchase_order", entityId: id, oldValue: { status: order.status }, newValue: { status: "cancelled" }, ip: actor.ip });
      return tx.purchaseOrder.findFirstOrThrow({ where: { id, business_id: businessId }, include: this.orderInclude() });
    });
  }

  async receivePurchaseOrder(businessId: string, actor: AuditActor, id: string, dto: ReceivePurchaseOrderDto) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockPurchaseOrder(tx, businessId, id);
      if (order.status !== "ordered" && order.status !== "partially_received") throw new ConflictException("PO harus berstatus dipesan atau diterima sebagian");
      const orderItems = await tx.purchaseOrderItem.findMany({ where: { purchase_order_id: id }, orderBy: [{ item_id: "asc" }, { variant_id: "asc" }] });
      const receiveById = new Map(dto.items.map((line) => [line.id, new Prisma.Decimal(String(line.quantity))]));
      if (dto.items.some((line) => !orderItems.some((orderItem) => orderItem.id === line.id))) throw new BadRequestException("Baris penerimaan tidak termasuk PO ini");

      for (const orderItem of orderItems) {
        const receiving = receiveById.get(orderItem.id);
        if (!receiving) continue;
        const ordered = new Prisma.Decimal(orderItem.quantity_ordered);
        const alreadyReceived = new Prisma.Decimal(orderItem.quantity_received);
        if (alreadyReceived.plus(receiving).greaterThan(ordered)) throw new BadRequestException("Jumlah diterima melebihi jumlah yang dipesan");
        const inventory = await this.lockInventory(tx, order.outlet_id, orderItem.item_id, orderItem.variant_id);
        const previousQty = new Prisma.Decimal(inventory.quantity_on_hand);
        const unitCost = new Prisma.Decimal(orderItem.unit_cost);
        const nextQty = previousQty.plus(receiving);
        // Stok lama kosong → HPP barang masuk. Stok lama tanpa HPP rata-rata (mis. stok awal)
        // dinilai dengan HPP katalog, bukan nol — nol akan menyeret rata-rata ke bawah.
        let nextAvgCost = unitCost;
        if (previousQty.greaterThan(0)) {
          const average = new Prisma.Decimal(inventory.avg_cost);
          const catalog = average.greaterThan(0) ? average : await this.catalogCost(tx, businessId, orderItem.item_id, orderItem.variant_id);
          const previousCost = catalog.greaterThan(0) ? catalog : unitCost;
          nextAvgCost = previousQty.times(previousCost).plus(receiving.times(unitCost)).dividedBy(nextQty).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        }

        await tx.inventory.update({ where: { id: inventory.id }, data: { quantity_on_hand: nextQty, avg_cost: nextAvgCost } });
        await tx.purchaseOrderItem.update({ where: { id: orderItem.id }, data: { quantity_received: alreadyReceived.plus(receiving) } });
        await tx.stockMovement.create({ data: { inventory_id: inventory.id, movement_type: "purchase_in", quantity: receiving, unit_cost: unitCost, reference_type: "purchase_order", reference_id: id, notes: order.po_number, created_by: actor.userId } });
      }

      const updatedItems = await tx.purchaseOrderItem.findMany({ where: { purchase_order_id: id } });
      const complete = updatedItems.every((line) => new Prisma.Decimal(line.quantity_received).greaterThanOrEqualTo(line.quantity_ordered));
      const status = complete ? "received" : "partially_received";
      await tx.purchaseOrder.update({ where: { id }, data: { status, ...(complete ? { received_at: new Date() } : {}) } });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.RECEIVE_PURCHASE_ORDER, entityType: "purchase_order", entityId: id, oldValue: { status: order.status }, newValue: { status, items: dto.items.map((line) => ({ id: line.id, quantity: String(line.quantity) })) }, ip: actor.ip });
      return tx.purchaseOrder.findFirstOrThrow({ where: { id, business_id: businessId }, include: this.orderInclude() });
    });
  }

  private async catalogCost(tx: Prisma.TransactionClient, businessId: string, itemId: string, variantId: string | null) {
    const item = await tx.item.findFirst({ where: { id: itemId, business_id: businessId }, select: { cost_price: true } });
    const variant = variantId ? await tx.itemVariant.findFirst({ where: { id: variantId, item_id: itemId }, select: { cost_adjustment: true } }) : null;
    return new Prisma.Decimal(item?.cost_price ?? 0).plus(variant?.cost_adjustment ?? 0);
  }

  private orderInclude() {
    return { outlet: { select: { id: true, name: true } }, supplier: { select: { id: true, name: true } }, items: { include: { item: { select: { id: true, name: true, unit: { select: { symbol: true } } } }, variant: { select: { id: true, name: true } } } } } satisfies Prisma.PurchaseOrderInclude;
  }

  private async getSupplier(businessId: string, id: string) {
    const supplier = await this.prisma.supplier.findFirst({ where: { id, business_id: businessId, deleted_at: null } });
    if (!supplier) throw new NotFoundException("Supplier tidak ditemukan");
    return supplier;
  }

  private async getPurchaseOrder(businessId: string, id: string) {
    const order = await this.prisma.purchaseOrder.findFirst({ where: { id, business_id: businessId }, include: { items: true } });
    if (!order) throw new NotFoundException("Purchase order tidak ditemukan");
    return order;
  }

  private async assertOutlet(businessId: string, outletId: string) {
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outletId, business_id: businessId, deleted_at: null } });
    if (!outlet) throw new NotFoundException("Outlet tidak ditemukan");
    return outlet;
  }

  private async assertOrderItems(businessId: string, targets: Array<{ itemId: string; variantId?: string | null }>) {
    const ids = [...new Set(targets.map((target) => target.itemId))];
    const items = await this.prisma.item.findMany({ where: { id: { in: ids }, business_id: businessId, deleted_at: null }, select: { id: true, track_stock: true } });
    if (items.length !== ids.length || items.some((item) => !item.track_stock)) throw new BadRequestException("Semua item PO harus aktif, milik bisnis ini, dan melacak stok");
    for (const target of targets) {
      const variants = await this.prisma.itemVariant.findMany({ where: { item_id: target.itemId, deleted_at: null, is_active: true }, select: { id: true } });
      if (target.variantId && !variants.some((variant) => variant.id === target.variantId)) throw new NotFoundException("Varian PO tidak ditemukan");
      if (!target.variantId && variants.length > 0) throw new BadRequestException(`Varian wajib dipilih untuk item ${target.itemId}`);
    }
  }

  private async lockPurchaseOrder(tx: Prisma.TransactionClient, businessId: string, id: string) {
    const rows = await tx.$queryRaw<Array<{ id: string; status: string; outlet_id: string; po_number: string }>>`
      SELECT id, status, outlet_id, po_number FROM purchase_orders WHERE id = ${id} AND business_id = ${businessId} FOR UPDATE
    `;
    if (!rows[0]) throw new NotFoundException("Purchase order tidak ditemukan");
    return rows[0];
  }

  private async lockInventory(tx: Prisma.TransactionClient, outletId: string, itemId: string, variantId: string | null) {
    const rows = await tx.$queryRaw<LockedInventory[]>`
      SELECT id, quantity_on_hand, avg_cost FROM inventory WHERE outlet_id = ${outletId} AND item_id = ${itemId} AND variant_id IS NOT DISTINCT FROM ${variantId} FOR UPDATE
    `;
    if (!rows[0]) throw new NotFoundException(`Stok item ${itemId} belum terdaftar di outlet`);
    return rows[0];
  }
}
