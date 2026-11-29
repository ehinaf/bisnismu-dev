import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { CreateStockTransferDto } from "./dto/create-stock-transfer.dto";
import { SetOutletItemPriceDto } from "./dto/set-outlet-item-price.dto";

interface LockedInventoryRow {
  id: string;
  quantity_on_hand: Prisma.Decimal | string;
  avg_cost: Prisma.Decimal | string;
}

@Injectable()
export class StockTransferService {
  constructor(private readonly prisma: PrismaService) {}

  async list(businessId: string) {
    return this.prisma.stockTransfer.findMany({
      where: { business_id: businessId },
      include: { from_outlet: { select: { id: true, name: true } }, to_outlet: { select: { id: true, name: true } }, items: { include: { item: { select: { name: true } }, variant: { select: { name: true } } } } },
      orderBy: { created_at: "desc" },
      take: 200,
    });
  }

  async create(businessId: string, actor: AuditActor, dto: CreateStockTransferDto) {
    const userId = actor.userId;
    if (dto.from_outlet_id === dto.to_outlet_id) throw new BadRequestException("Outlet asal dan tujuan harus berbeda");
    await this.assertOutlet(businessId, dto.from_outlet_id);
    await this.assertOutlet(businessId, dto.to_outlet_id);
    await this.assertItems(businessId, dto.items.map((line) => ({ itemId: line.item_id, variantId: line.variant_id })));

    return this.prisma.$transaction(async (tx) => {
      const transferNumber = `TRF-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomUUID().slice(0, 8).toUpperCase()}`;
      const transfer = await tx.stockTransfer.create({
        data: {
          business_id: businessId,
          from_outlet_id: dto.from_outlet_id,
          to_outlet_id: dto.to_outlet_id,
          transfer_number: transferNumber,
          notes: dto.notes,
          created_by: userId,
          items: { create: dto.items.map((line) => ({ item_id: line.item_id, variant_id: line.variant_id ?? null, quantity: new Prisma.Decimal(String(line.quantity)) })) },
        },
      });
      await writeAuditLog(tx, { businessId, userId, action: AUDIT_ACTIONS.CREATE_STOCK_TRANSFER, entityType: "stock_transfer", entityId: transfer.id, newValue: { transfer_number: transfer.transfer_number, from_outlet_id: dto.from_outlet_id, to_outlet_id: dto.to_outlet_id, status: "draft" }, ip: actor.ip });
      return tx.stockTransfer.findFirstOrThrow({ where: { id: transfer.id, business_id: businessId }, include: { items: { include: { item: true, variant: true } }, from_outlet: true, to_outlet: true } });
    });
  }

  async send(businessId: string, transferId: string, actor: AuditActor) {
    const userId = actor.userId;
    return this.prisma.$transaction(async (tx) => {
      const transfer = await this.lockTransfer(tx, businessId, transferId);
      if (transfer.status !== "draft") throw new ConflictException("Hanya transfer draft yang dapat dikirim");
      const items = await tx.stockTransferItem.findMany({ where: { stock_transfer_id: transferId }, orderBy: [{ item_id: "asc" }, { variant_id: "asc" }] });
      for (const item of items) {
        const row = await this.lockInventory(tx, transfer.from_outlet_id, item.item_id, item.variant_id);
        const current = new Prisma.Decimal(row.quantity_on_hand);
        const quantity = new Prisma.Decimal(item.quantity);
        if (current.lessThan(quantity)) throw new ConflictException(`Stok item ${item.item_id} tidak cukup untuk transfer`);
        // HPP saat barang keluar disimpan di mutasi: dipakai saat diterima / dibatalkan.
        const average = new Prisma.Decimal(row.avg_cost);
        const unitCost = average.greaterThan(0) ? average : await this.referenceCost(tx, businessId, item.item_id, item.variant_id);
        await tx.inventory.update({ where: { id: row.id }, data: { quantity_on_hand: current.minus(quantity) } });
        await tx.stockMovement.create({ data: { inventory_id: row.id, movement_type: "transfer_out", quantity: quantity.negated(), unit_cost: unitCost, reference_type: "stock_transfer", reference_id: transferId, notes: transfer.transfer_number, created_by: userId } });
      }
      await tx.stockTransfer.update({ where: { id: transferId }, data: { status: "sent" } });
      await writeAuditLog(tx, { businessId, userId, action: AUDIT_ACTIONS.SEND_STOCK_TRANSFER, entityType: "stock_transfer", entityId: transferId, oldValue: { status: "draft" }, newValue: { status: "sent" }, ip: actor.ip });
      return tx.stockTransfer.findFirstOrThrow({ where: { id: transferId, business_id: businessId }, include: { items: true, from_outlet: true, to_outlet: true } });
    });
  }

  async receive(businessId: string, transferId: string, actor: AuditActor) {
    const userId = actor.userId;
    return this.prisma.$transaction(async (tx) => {
      const transfer = await this.lockTransfer(tx, businessId, transferId);
      if (transfer.status !== "sent") throw new ConflictException("Hanya transfer terkirim yang dapat diterima");
      await this.putBack(tx, transferId, transfer.to_outlet_id, transfer.transfer_number, userId);
      await tx.stockTransfer.update({ where: { id: transferId }, data: { status: "received", received_at: new Date() } });
      await writeAuditLog(tx, { businessId, userId, action: AUDIT_ACTIONS.RECEIVE_STOCK_TRANSFER, entityType: "stock_transfer", entityId: transferId, oldValue: { status: "sent" }, newValue: { status: "received" }, ip: actor.ip });
      return tx.stockTransfer.findFirstOrThrow({ where: { id: transferId, business_id: businessId }, include: { items: true, from_outlet: true, to_outlet: true } });
    });
  }

  async cancel(businessId: string, transferId: string, actor: AuditActor) {
    const userId = actor.userId;
    return this.prisma.$transaction(async (tx) => {
      const transfer = await this.lockTransfer(tx, businessId, transferId);
      if (transfer.status !== "draft" && transfer.status !== "sent") throw new ConflictException("Hanya transfer draft atau terkirim yang dapat dibatalkan");
      // Barang yang sudah dikirim tetapi belum diterima kembali ke outlet asal.
      if (transfer.status === "sent") await this.putBack(tx, transferId, transfer.from_outlet_id, `Batal ${transfer.transfer_number}`, userId);
      await tx.stockTransfer.update({ where: { id: transferId }, data: { status: "cancelled" } });
      await writeAuditLog(tx, { businessId, userId, action: AUDIT_ACTIONS.CANCEL_STOCK_TRANSFER, entityType: "stock_transfer", entityId: transferId, oldValue: { status: transfer.status }, newValue: { status: "cancelled" }, ip: actor.ip });
      return tx.stockTransfer.findFirstOrThrow({ where: { id: transferId, business_id: businessId }, include: { items: true, from_outlet: true, to_outlet: true } });
    });
  }

  /** Tambah stok transfer ke satu outlet dengan HPP rata-rata bergerak dari harga saat dikirim. */
  private async putBack(tx: Prisma.TransactionClient, transferId: string, outletId: string, notes: string, userId: string | null) {
    const sent = await tx.stockMovement.findMany({
      where: { reference_type: "stock_transfer", reference_id: transferId, movement_type: "transfer_out" },
      select: { unit_cost: true, inventory: { select: { item_id: true, variant_id: true } } },
    });
    const items = await tx.stockTransferItem.findMany({ where: { stock_transfer_id: transferId }, orderBy: [{ item_id: "asc" }, { variant_id: "asc" }] });
    for (const item of items) {
      const row = await this.lockInventory(tx, outletId, item.item_id, item.variant_id);
      const quantity = new Prisma.Decimal(item.quantity);
      const current = new Prisma.Decimal(row.quantity_on_hand);
      const average = new Prisma.Decimal(row.avg_cost);
      const unitCost = sent.find((m) => m.inventory.item_id === item.item_id && m.inventory.variant_id === item.variant_id)?.unit_cost ?? null;
      let nextAverage = average;
      if (unitCost?.greaterThan(0)) {
        // Stok lama kosong atau HPP-nya belum pernah diisi → pakai HPP barang masuk.
        nextAverage = current.lessThanOrEqualTo(0) || average.lessThanOrEqualTo(0)
          ? unitCost
          : current.times(average).plus(quantity.times(unitCost)).dividedBy(current.plus(quantity)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      }
      await tx.inventory.update({ where: { id: row.id }, data: { quantity_on_hand: current.plus(quantity), avg_cost: nextAverage } });
      await tx.stockMovement.create({ data: { inventory_id: row.id, movement_type: "transfer_in", quantity, unit_cost: unitCost, reference_type: "stock_transfer", reference_id: transferId, notes, created_by: userId } });
    }
  }

  /** HPP katalog (item + penyesuaian varian) — dipakai bila stok belum punya HPP rata-rata. */
  private async referenceCost(tx: Prisma.TransactionClient, businessId: string, itemId: string, variantId: string | null) {
    const item = await tx.item.findFirst({ where: { id: itemId, business_id: businessId }, select: { cost_price: true } });
    const variant = variantId ? await tx.itemVariant.findFirst({ where: { id: variantId, item_id: itemId }, select: { cost_adjustment: true } }) : null;
    return new Prisma.Decimal(item?.cost_price ?? 0).plus(variant?.cost_adjustment ?? 0);
  }

  async listOutletPrices(businessId: string, outletId: string) {
    await this.assertOutlet(businessId, outletId);
    return this.prisma.outletItemPrice.findMany({ where: { outlet_id: outletId, item: { business_id: businessId, deleted_at: null } }, include: { item: { select: { id: true, name: true, base_price: true } }, variant: { select: { id: true, name: true } } }, orderBy: [{ item: { name: "asc" } }, { variant: { name: "asc" } }] });
  }

  async setOutletPrice(businessId: string, actor: AuditActor, dto: SetOutletItemPriceDto) {
    const userId = actor.userId;
    await this.assertOutlet(businessId, dto.outlet_id);
    const item = await this.prisma.item.findFirst({ where: { id: dto.item_id, business_id: businessId, deleted_at: null } });
    if (!item) throw new NotFoundException("Item tidak ditemukan");
    const variant = await this.prisma.itemVariant.findFirst({ where: { id: dto.variant_id, item_id: dto.item_id, deleted_at: null } });
    if (!variant) throw new NotFoundException("Varian tidak ditemukan");
    const price = new Prisma.Decimal(String(dto.price));
    return this.prisma.$transaction(async (tx) => {
      const previous = await tx.outletItemPrice.findUnique({ where: { outlet_id_item_id_variant_id: { outlet_id: dto.outlet_id, item_id: dto.item_id, variant_id: dto.variant_id } } });
      const result = await tx.outletItemPrice.upsert({ where: { outlet_id_item_id_variant_id: { outlet_id: dto.outlet_id, item_id: dto.item_id, variant_id: dto.variant_id } }, create: { outlet_id: dto.outlet_id, item_id: dto.item_id, variant_id: dto.variant_id, price }, update: { price } });
      await writeAuditLog(tx, { businessId, userId, action: AUDIT_ACTIONS.UPDATE_OUTLET_ITEM_PRICE, entityType: "outlet_item_price", entityId: dto.item_id, oldValue: previous ? { outlet_id: dto.outlet_id, item_id: dto.item_id, variant_id: dto.variant_id, price: previous.price.toString() } : undefined, newValue: { outlet_id: dto.outlet_id, item_id: dto.item_id, variant_id: dto.variant_id, price: result.price.toString() }, ip: actor.ip });
      return result;
    });
  }

  private async assertOutlet(businessId: string, outletId: string) {
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outletId, business_id: businessId, deleted_at: null } });
    if (!outlet) throw new NotFoundException("Outlet tidak ditemukan");
    return outlet;
  }

  private async assertItems(businessId: string, targets: Array<{ itemId: string; variantId?: string | null }>) {
    const ids = [...new Set(targets.map((target) => target.itemId))];
    const items = await this.prisma.item.findMany({ where: { id: { in: ids }, business_id: businessId, deleted_at: null }, select: { id: true, track_stock: true } });
    if (items.length !== ids.length || items.some((item) => !item.track_stock)) throw new BadRequestException("Semua item transfer harus aktif, milik bisnis ini, dan melacak stok");
    for (const target of targets) {
      const item = items.find((candidate) => candidate.id === target.itemId)!;
      const activeVariants = await this.prisma.itemVariant.findMany({ where: { item_id: target.itemId, deleted_at: null, is_active: true }, select: { id: true } });
      if (target.variantId) {
        if (!activeVariants.some((variant) => variant.id === target.variantId)) throw new NotFoundException("Varian transfer tidak ditemukan");
      } else if (activeVariants.length > 0) {
        throw new BadRequestException(`Varian wajib dipilih untuk item ${target.itemId}`);
      }
      if (!item.track_stock) throw new BadRequestException("Item transfer harus melacak stok");
    }
  }

  private async lockTransfer(tx: Prisma.TransactionClient, businessId: string, transferId: string) {
    const rows = await tx.$queryRaw<Array<{ id: string; status: string; from_outlet_id: string; to_outlet_id: string; transfer_number: string }>>`
      SELECT id, status, from_outlet_id, to_outlet_id, transfer_number FROM stock_transfers
      WHERE id = ${transferId} AND business_id = ${businessId} FOR UPDATE
    `;
    if (!rows[0]) throw new NotFoundException("Transfer stok tidak ditemukan");
    return rows[0];
  }

  private async lockInventory(tx: Prisma.TransactionClient, outletId: string, itemId: string, variantId: string | null) {
    const rows = await tx.$queryRaw<LockedInventoryRow[]>`
      SELECT id, quantity_on_hand, avg_cost FROM inventory
      WHERE outlet_id = ${outletId} AND item_id = ${itemId} AND variant_id IS NOT DISTINCT FROM ${variantId}
      FOR UPDATE
    `;
    if (!rows[0]) throw new NotFoundException(`Stok item ${itemId} belum terdaftar di outlet`);
    return rows[0];
  }
}
