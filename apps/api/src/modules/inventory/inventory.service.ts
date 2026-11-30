import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog } from "../../common/audit/audit-log";
import { nextDate, resolveTimeZone, zonedDayStart } from "../../common/utils/business-time";
import { AdjustInventoryDto } from "./dto/adjust-inventory.dto";
import { AdjustBatchLineDto, AdjustInventoryBatchDto } from "./dto/adjust-inventory-batch.dto";
import { MovementHistoryQueryDto } from "./dto/movement-history-query.dto";
import { UpdateReorderLevelDto } from "./dto/update-reorder-level.dto";

interface InventoryLockRow {
  id: string;
  quantity_on_hand: Prisma.Decimal | string;
}

type MovementType = NonNullable<AdjustInventoryDto["movement_type"]>;

interface AdjustmentContext {
  businessId: string;
  userId: string;
  ip: string | null;
  reason: string;
  movementType: MovementType;
  clientRef?: string;
}

/** Urutan kunci yang sama dengan penjualan (item lalu varian) supaya tidak deadlock. */
const stockKey = (line: Pick<AdjustBatchLineDto, "item_id" | "variant_id">) =>
  `${line.item_id}:${line.variant_id ?? ""}`;

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertOutletInBusiness(business_id: string, outlet_id: string) {
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outlet_id, business_id, deleted_at: null } });
    if (!outlet) throw new NotFoundException("Outlet tidak ditemukan");
    return outlet;
  }

  /**
   * Stok per outlet untuk halaman Stok: hanya item yang melacak stok dan belum
   * dihapus. Item bervarian dijual per varian, jadi baris induknya (variant_id
   * NULL) disembunyikan — yang tampil baris tiap varian aktif.
   */
  async list(business_id: string, outlet_id: string) {
    await this.assertOutletInBusiness(business_id, outlet_id);
    const rows = await this.prisma.inventory.findMany({
      where: {
        outlet_id,
        item: { business_id, track_stock: true, deleted_at: null },
        OR: [{ variant_id: null }, { variant: { deleted_at: null } }],
      },
      include: {
        item: {
          select: {
            name: true,
            sku: true,
            barcode: true,
            unit: { select: { symbol: true, allow_decimal: true } },
            _count: { select: { variants: { where: { deleted_at: null } } } },
          },
        },
        variant: { select: { name: true, barcode: true } },
      },
      orderBy: [{ item: { name: "asc" } }, { variant: { name: "asc" } }],
    });
    return rows
      .filter((r) => r.variant_id !== null || r.item._count.variants === 0)
      .map((r) => ({
        id: r.id,
        item_id: r.item_id,
        variant_id: r.variant_id,
        item_name: r.item.name,
        variant_name: r.variant?.name ?? null,
        sku: r.item.sku,
        // Baris varian hanya cocok dengan barcode variannya sendiri.
        barcode: r.variant ? r.variant.barcode : r.item.barcode,
        unit_symbol: r.item.unit?.symbol ?? null,
        allow_decimal: r.item.unit?.allow_decimal ?? false,
        quantity_on_hand: r.quantity_on_hand,
        reorder_level: r.reorder_level,
        updated_at: r.updated_at,
      }));
  }

  async updateReorderLevel(business_id: string, dto: UpdateReorderLevelDto) {
    await this.assertOutletInBusiness(business_id, dto.outlet_id);
    const row = await this.prisma.inventory.findFirst({
      where: {
        outlet_id: dto.outlet_id,
        item_id: dto.item_id,
        variant_id: dto.variant_id ?? null,
        item: { business_id, deleted_at: null },
      },
      select: { id: true },
    });
    if (!row) throw new NotFoundException("Baris stok tidak ditemukan");
    return this.prisma.inventory.update({
      where: { id: row.id },
      data: { reorder_level: new Prisma.Decimal(String(dto.reorder_level)) },
      select: { id: true, reorder_level: true },
    });
  }

  /** Stok ≤ batas minimum (termasuk yang habis) — sama dengan baris di halaman Stok. */
  async lowStock(business_id: string, outlet_id: string) {
    const rows = await this.list(business_id, outlet_id);
    return rows.filter((r) => r.quantity_on_hand.lessThanOrEqualTo(r.reorder_level));
  }

  async movements(business_id: string, outlet_id: string, item_id?: string) {
    await this.assertOutletInBusiness(business_id, outlet_id);
    return this.prisma.stockMovement.findMany({
      where: {
        inventory: {
          outlet_id,
          ...(item_id ? { item_id } : {}),
        },
      },
      include: {
        inventory: { select: { item: { select: { name: true } }, variant: { select: { name: true } } } },
        creator: { select: { name: true } },
      },
      orderBy: { created_at: "desc" },
      take: 200,
    });
  }

  /**
   * Riwayat semua pergerakan satu outlet dengan filter & paginasi. `actors` =
   * petugas yang punya pergerakan pada rentang & filter lain (untuk pilihan filter).
   */
  async movementHistory(business_id: string, query: MovementHistoryQueryDto) {
    await this.assertOutletInBusiness(business_id, query.outlet_id);
    const business = await this.prisma.business.findUnique({
      where: { id: business_id },
      select: { timezone: true },
    });
    const timeZone = resolveTimeZone(business?.timezone);
    const page = query.page ?? 1;
    const pageSize = query.page_size ?? 50;

    // Tiap kata harus cocok di nama barang, SKU, atau nama varian ("kopi large").
    const words = query.q?.trim().split(/\s+/).filter(Boolean) ?? [];
    const base: Prisma.StockMovementWhereInput = {
      inventory: {
        outlet_id: query.outlet_id,
        item: { business_id },
        AND: words.map((word) => {
          const contains = { contains: word, mode: "insensitive" as const };
          return { OR: [{ item: { name: contains } }, { item: { sku: contains } }, { variant: { name: contains } }] };
        }),
      },
      ...(query.from || query.to
        ? {
            created_at: {
              ...(query.from ? { gte: zonedDayStart(query.from, timeZone) } : {}),
              ...(query.to ? { lt: zonedDayStart(nextDate(query.to), timeZone) } : {}),
            },
          }
        : {}),
      ...(query.type ? { movement_type: query.type } : {}),
    };
    const where: Prisma.StockMovementWhereInput = { ...base, ...(query.user_id ? { created_by: query.user_id } : {}) };

    const [rows, total, creators] = await Promise.all([
      this.prisma.stockMovement.findMany({
        where,
        include: {
          inventory: {
            select: {
              item: { select: { name: true, sku: true, unit: { select: { symbol: true } } } },
              variant: { select: { name: true } },
            },
          },
          creator: { select: { name: true } },
        },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.stockMovement.count({ where }),
      this.prisma.stockMovement.groupBy({ by: ["created_by"], where: base }),
    ]);

    const actorIds = creators.map((c) => c.created_by).filter((id): id is string => id !== null);
    const actors = actorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: actorIds }, business_id },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        })
      : [];

    return { rows, total, page, page_size: pageSize, actors };
  }

  async adjust(business_id: string, userId: string, dto: AdjustInventoryDto, ip: string | null = null) {
    this.assertValidLine(dto, dto.movement_type);
    return this.prisma.$transaction(async (tx) => {
      await this.assertOutletInTx(tx, business_id, dto.outlet_id);

      const item = await tx.item.findFirst({ where: { id: dto.item_id, business_id, deleted_at: null } });
      if (!item) throw new NotFoundException("Item tidak ditemukan");

      const row = await this.lockStockRow(tx, dto.outlet_id, dto, item.name);

      // Dicek sesudah baris dikunci: kiriman ulang yang berbarengan menunggu
      // yang pertama commit, lalu melihat pergerakannya di sini.
      if (dto.client_ref) {
        const applied = await tx.stockMovement.findFirst({
          where: { inventory_id: row.id, client_ref: dto.client_ref },
          select: { id: true },
        });
        if (applied) return tx.inventory.findUniqueOrThrow({ where: { id: row.id } });
      }

      const context: AdjustmentContext = {
        businessId: business_id,
        userId,
        ip,
        reason: dto.reason,
        movementType: dto.movement_type ?? "adjustment",
        clientRef: dto.client_ref,
      };
      const { updated } = await this.applyAdjustment(tx, context, row, dto, item.name);
      return updated;
    });
  }

  /**
   * Penyesuaian banyak barang sekaligus dalam satu transaksi: satu baris gagal
   * (mis. stok kurang) berarti tidak ada yang berubah. `adjusted` = jumlah baris
   * yang stoknya benar-benar berubah; `replayed` = kiriman ini sudah diterapkan.
   */
  async adjustBatch(business_id: string, userId: string, dto: AdjustInventoryBatchDto, ip: string | null = null) {
    for (const line of dto.lines) this.assertValidLine(line, dto.movement_type);
    if (new Set(dto.lines.map(stockKey)).size !== dto.lines.length) {
      throw new BadRequestException("Ada barang yang tercantum lebih dari sekali");
    }
    const lines = [...dto.lines].sort((a, b) => (stockKey(a) < stockKey(b) ? -1 : 1));

    return this.prisma.$transaction(
      async (tx) => {
        await this.assertOutletInTx(tx, business_id, dto.outlet_id);

        const items = await tx.item.findMany({
          where: { id: { in: lines.map((l) => l.item_id) }, business_id, deleted_at: null },
          select: { id: true, name: true, variants: { select: { id: true, name: true } } },
        });
        const itemById = new Map(items.map((item) => [item.id, item]));

        // Kunci semua baris dulu, baru cek kiriman ulang.
        const locked: Array<{ line: AdjustBatchLineDto; row: InventoryLockRow; name: string }> = [];
        for (const line of lines) {
          const item = itemById.get(line.item_id);
          if (!item) throw new NotFoundException("Item tidak ditemukan");
          const variant = item.variants.find((v) => v.id === line.variant_id);
          const name = variant ? `${item.name} · ${variant.name}` : item.name;
          locked.push({ line, name, row: await this.lockStockRow(tx, dto.outlet_id, line, name) });
        }

        const applied = await tx.stockMovement.findFirst({
          where: { inventory_id: { in: locked.map((l) => l.row.id) }, client_ref: dto.client_ref },
          select: { id: true },
        });
        if (applied) return { adjusted: 0, replayed: true };

        const context: AdjustmentContext = {
          businessId: business_id,
          userId,
          ip,
          reason: dto.reason,
          movementType: dto.movement_type ?? "adjustment",
          clientRef: dto.client_ref,
        };
        let adjusted = 0;
        for (const { line, row, name } of locked) {
          const { changed } = await this.applyAdjustment(tx, context, row, line, name);
          if (changed) adjusted += 1;
        }
        return { adjusted, replayed: false };
      },
      // Sampai 200 baris, masing-masing beberapa query — lebih lama dari batas bawaan 5 detik.
      { timeout: 30_000 },
    );
  }

  private assertValidLine(
    line: Pick<AdjustBatchLineDto, "delta" | "new_quantity">,
    movementType: MovementType | undefined,
  ) {
    if ((line.new_quantity === undefined) === (line.delta === undefined)) {
      throw new BadRequestException("Isi salah satu: jumlah akhir atau perubahan stok");
    }
    if (movementType === "waste" && !(line.delta !== undefined && line.delta < 0)) {
      throw new BadRequestException("Barang rusak/terbuang hanya untuk pengurangan stok");
    }
  }

  private async assertOutletInTx(tx: Prisma.TransactionClient, business_id: string, outlet_id: string) {
    const outlet = await tx.outlet.findFirst({ where: { id: outlet_id, business_id, deleted_at: null } });
    if (!outlet) throw new NotFoundException("Outlet tidak ditemukan");
  }

  private async lockStockRow(
    tx: Prisma.TransactionClient,
    outlet_id: string,
    line: Pick<AdjustBatchLineDto, "item_id" | "variant_id">,
    name: string,
  ) {
    const variantId = line.variant_id ?? null;
    const rows = await tx.$queryRaw<InventoryLockRow[]>`
      SELECT id, quantity_on_hand FROM inventory
      WHERE outlet_id = ${outlet_id} AND item_id = ${line.item_id} AND variant_id IS NOT DISTINCT FROM ${variantId}
      FOR UPDATE
    `;
    if (!rows[0]) throw new NotFoundException(`Baris inventory untuk "${name}" belum terdaftar di outlet ini`);
    return rows[0];
  }

  /** Ubah satu baris yang SUDAH dikunci, catat pergerakan & audit bila stok berubah. */
  private async applyAdjustment(
    tx: Prisma.TransactionClient,
    context: AdjustmentContext,
    row: InventoryLockRow,
    line: Pick<AdjustBatchLineDto, "delta" | "new_quantity">,
    name: string,
  ) {
    const current = new Prisma.Decimal(row.quantity_on_hand);
    const newQuantity =
      line.delta !== undefined
        ? current.plus(new Prisma.Decimal(String(line.delta)))
        : new Prisma.Decimal(String(line.new_quantity));
    if (newQuantity.isNegative()) {
      throw new BadRequestException(`Stok "${name}" tidak cukup untuk dikurangi (tersedia ${current.toString()})`);
    }
    const delta = newQuantity.minus(current);

    const updated = await tx.inventory.update({
      where: { id: row.id },
      data: { quantity_on_hand: newQuantity },
    });

    if (delta.isZero()) return { updated, changed: false };

    await tx.stockMovement.create({
      data: {
        inventory_id: row.id,
        movement_type: context.movementType,
        quantity: delta,
        reference_type: "manual",
        client_ref: context.clientRef,
        notes: context.reason,
        created_by: context.userId,
      },
    });
    await writeAuditLog(tx, {
      businessId: context.businessId,
      userId: context.userId,
      action: AUDIT_ACTIONS.ADJUST_STOCK,
      entityType: "inventory",
      entityId: row.id,
      oldValue: { quantity_on_hand: current.toString() },
      newValue: {
        quantity_on_hand: newQuantity.toString(),
        reason: context.reason,
        ...(context.movementType === "waste" ? { movement_type: context.movementType } : {}),
      },
      ip: context.ip,
    });
    return { updated, changed: true };
  }
}
