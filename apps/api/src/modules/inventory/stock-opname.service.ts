import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { CreateStockOpnameDto } from "./dto/create-stock-opname.dto";
import { UpdateStockOpnameDto } from "./dto/update-stock-opname.dto";

interface LockedInventory {
  id: string;
  quantity_on_hand: Prisma.Decimal | string;
  item_id: string;
  variant_id: string | null;
}

/** Opname besar mengunci & mengubah ratusan baris — lebih lama dari batas bawaan 5 detik. */
const OPNAME_TX = { timeout: 30_000 };

@Injectable()
export class StockOpnameService {
  constructor(private readonly prisma: PrismaService) {}

  async list(businessId: string, outletId: string) {
    await this.assertOutlet(businessId, outletId);
    return this.prisma.stockOpname.findMany({ where: { outlet_id: outletId, outlet: { business_id: businessId } }, include: this.includeItems(), orderBy: { created_at: "desc" }, take: 100 });
  }

  async create(businessId: string, actor: AuditActor, dto: CreateStockOpnameDto) {
    await this.assertOutlet(businessId, dto.outlet_id);
    return this.prisma.$transaction(async (tx) => {
      const inventory = await tx.inventory.findMany({
        where: { outlet_id: dto.outlet_id, item: { business_id: businessId, track_stock: true, deleted_at: null }, OR: [{ variant_id: null }, { variant: { deleted_at: null, is_active: true } }] },
        include: { item: { select: { id: true, name: true, _count: { select: { variants: { where: { deleted_at: null, is_active: true } } } } } }, variant: { select: { id: true } } },
        orderBy: [{ item_id: "asc" }, { variant_id: "asc" }],
      });
      const snapshots = inventory.filter((row) => row.variant_id !== null || row.item._count.variants === 0);
      const opname = await tx.stockOpname.create({
        data: {
          outlet_id: dto.outlet_id,
          opname_number: `OPN-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomUUID().slice(0, 8).toUpperCase()}`,
          notes: dto.notes,
          created_by: actor.userId,
          items: { create: snapshots.map((row) => ({ item_id: row.item_id, variant_id: row.variant_id, system_qty: row.quantity_on_hand, counted_qty: row.quantity_on_hand })) },
        },
      });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.CREATE_STOCK_OPNAME, entityType: "stock_opname", entityId: opname.id, newValue: { opname_number: opname.opname_number, outlet_id: dto.outlet_id, item_count: snapshots.length, status: "draft" }, ip: actor.ip });
      return tx.stockOpname.findFirstOrThrow({ where: { id: opname.id }, include: this.includeItems() });
    });
  }

  async getOne(businessId: string, id: string) {
    const opname = await this.prisma.stockOpname.findFirst({ where: { id, outlet: { business_id: businessId } }, include: this.includeItems() });
    if (!opname) throw new NotFoundException("Stock opname tidak ditemukan");
    return opname;
  }

  async updateCounts(businessId: string, actor: AuditActor, id: string, dto: UpdateStockOpnameDto) {
    return this.prisma.$transaction(async (tx) => {
      const opname = await this.lockOpname(tx, businessId, id);
      if (opname.status !== "draft") throw new ConflictException("Hanya stock opname draft yang dapat diubah");
      const existing = await tx.stockOpnameItem.findMany({ where: { stock_opname_id: id }, select: { id: true, item_id: true, variant_id: true }, orderBy: [{ item_id: "asc" }, { variant_id: "asc" }] });
      const counted = new Map(dto.items.map((line) => [line.id, line.counted_qty]));
      if (dto.items.some((line) => !existing.some((row) => row.id === line.id))) throw new BadRequestException("Baris hitungan bukan bagian dari stock opname ini");
      for (const row of existing) {
        const value = counted.get(row.id);
        if (value === undefined) continue;
        // Pembanding = stok sistem PADA SAAT dihitung, sehingga selisihnya tetap benar
        // walau ada penjualan sebelum atau sesudah hitungan ini.
        const inventory = await this.lockInventory(tx, opname.outlet_id, row.item_id, row.variant_id);
        await tx.stockOpnameItem.update({ where: { id: row.id }, data: { system_qty: inventory.quantity_on_hand, counted_qty: new Prisma.Decimal(String(value)), counted_at: new Date() } });
      }
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.UPDATE_STOCK_OPNAME, entityType: "stock_opname", entityId: id, newValue: { items: dto.items.map((line) => ({ id: line.id, counted_qty: String(line.counted_qty) })) }, ip: actor.ip });
      return tx.stockOpname.findFirstOrThrow({ where: { id }, include: this.includeItems() });
    }, OPNAME_TX);
  }

  async complete(businessId: string, actor: AuditActor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const opname = await this.lockOpname(tx, businessId, id);
      if (opname.status !== "draft") throw new ConflictException("Stock opname ini sudah diproses");
      const counts = await tx.stockOpnameItem.findMany({ where: { stock_opname_id: id }, orderBy: [{ item_id: "asc" }, { variant_id: "asc" }] });
      const deltas: Array<{ item_id: string; variant_id: string | null; difference: string }> = [];
      for (const count of counts) {
        const difference = new Prisma.Decimal(count.counted_qty).minus(count.system_qty);
        // Baris yang tidak dihitung (atau cocok) tidak menyentuh stok.
        if (difference.isZero()) continue;
        const inventory = await this.lockInventory(tx, opname.outlet_id, count.item_id, count.variant_id);
        const nextQty = new Prisma.Decimal(inventory.quantity_on_hand).plus(difference);
        if (nextQty.isNegative()) throw new ConflictException("Stok sudah berkurang melebihi hasil hitung — hitung ulang item yang selisih");
        await tx.inventory.update({ where: { id: inventory.id }, data: { quantity_on_hand: nextQty } });
        await tx.stockMovement.create({ data: { inventory_id: inventory.id, movement_type: "adjustment", quantity: difference, reference_type: "stock_opname", reference_id: id, notes: `Stock opname ${opname.opname_number}`, created_by: actor.userId } });
        deltas.push({ item_id: count.item_id, variant_id: count.variant_id, difference: difference.toString() });
      }
      await tx.stockOpname.update({ where: { id }, data: { status: "completed", completed_at: new Date() } });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.COMPLETE_STOCK_OPNAME, entityType: "stock_opname", entityId: id, oldValue: { status: "draft" }, newValue: { status: "completed", differences: deltas }, ip: actor.ip });
      return tx.stockOpname.findFirstOrThrow({ where: { id }, include: this.includeItems() });
    }, OPNAME_TX);
  }

  async cancel(businessId: string, actor: AuditActor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const opname = await this.lockOpname(tx, businessId, id);
      if (opname.status !== "draft") throw new ConflictException("Hanya stock opname draft yang dapat dibatalkan");
      await tx.stockOpname.update({ where: { id }, data: { status: "cancelled" } });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.CANCEL_STOCK_OPNAME, entityType: "stock_opname", entityId: id, oldValue: { status: "draft" }, newValue: { status: "cancelled" }, ip: actor.ip });
      return tx.stockOpname.findFirstOrThrow({ where: { id }, include: this.includeItems() });
    });
  }

  private includeItems() {
    return { outlet: { select: { id: true, name: true } }, items: { include: { item: { select: { id: true, name: true, sku: true, barcode: true, unit: { select: { symbol: true, allow_decimal: true } } } }, variant: { select: { id: true, name: true, barcode: true } } }, orderBy: [{ item_id: "asc" }, { variant_id: "asc" }] } } satisfies Prisma.StockOpnameInclude;
  }

  private async assertOutlet(businessId: string, outletId: string) {
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outletId, business_id: businessId, deleted_at: null } });
    if (!outlet) throw new NotFoundException("Outlet tidak ditemukan");
    return outlet;
  }

  private async lockOpname(tx: Prisma.TransactionClient, businessId: string, id: string) {
    const rows = await tx.$queryRaw<Array<{ id: string; status: string; outlet_id: string; opname_number: string }>>`
      SELECT o.id, o.status, o.outlet_id, o.opname_number FROM stock_opnames o
      JOIN outlets outlet ON outlet.id = o.outlet_id
      WHERE o.id = ${id} AND outlet.business_id = ${businessId} FOR UPDATE OF o
    `;
    if (!rows[0]) throw new NotFoundException("Stock opname tidak ditemukan");
    return rows[0];
  }

  private async lockInventory(tx: Prisma.TransactionClient, outletId: string, itemId: string, variantId: string | null) {
    const rows = await tx.$queryRaw<LockedInventory[]>`
      SELECT id, item_id, variant_id, quantity_on_hand FROM inventory
      WHERE outlet_id = ${outletId} AND item_id = ${itemId} AND variant_id IS NOT DISTINCT FROM ${variantId} FOR UPDATE
    `;
    if (!rows[0]) throw new NotFoundException(`Stok item ${itemId} belum terdaftar di outlet`);
    return rows[0];
  }
}
