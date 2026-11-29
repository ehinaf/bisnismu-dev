import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type PriceTier } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { CreatePriceTierDto } from "./dto/create-price-tier.dto";
import { UpdatePriceTierDto } from "./dto/update-price-tier.dto";

const snapshot = (t: PriceTier) => ({
  item_id: t.item_id,
  variant_id: t.variant_id,
  min_qty: t.min_qty.toString(),
  max_qty: t.max_qty?.toString() ?? null,
  price: t.price.toString(),
});

const decimal = (value: number) => new Prisma.Decimal(String(value));

@Injectable()
export class PriceTierService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertItemInBusiness(db: Prisma.TransactionClient, business_id: string, item_id: string) {
    const item = await db.item.findFirst({ where: { id: item_id, business_id, deleted_at: null } });
    if (!item) throw new NotFoundException("Item tidak ditemukan");
    return item;
  }

  private async findTier(db: Prisma.TransactionClient, item_id: string, tierId: string) {
    const tier = await db.priceTier.findFirst({ where: { id: tierId, item_id, deleted_at: null } });
    if (!tier) throw new NotFoundException("Tier harga tidak ditemukan");
    return tier;
  }

  /**
   * Tier boleh tumpang tindih (penjualan memilih min_qty terbesar yang cocok),
   * tapi dua tier dengan min_qty sama pada varian yang sama membuat harga acak.
   */
  private async assertRange(
    tx: Prisma.TransactionClient,
    tier: { item_id: string; variant_id: string | null; min_qty: Prisma.Decimal; max_qty: Prisma.Decimal | null },
    excludeId?: string,
  ) {
    if (tier.max_qty && tier.max_qty.lessThan(tier.min_qty)) {
      throw new BadRequestException("Jumlah maksimal tidak boleh lebih kecil dari jumlah minimal");
    }
    // Kunci baris item supaya dua penyimpanan bersamaan tidak lolos cek duplikat.
    await tx.$queryRaw`SELECT id FROM items WHERE id = ${tier.item_id} FOR NO KEY UPDATE`;
    const twin = await tx.priceTier.findFirst({
      where: {
        item_id: tier.item_id,
        variant_id: tier.variant_id,
        min_qty: tier.min_qty,
        deleted_at: null,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (twin) throw new ConflictException(`Sudah ada harga untuk minimal ${tier.min_qty.toString()}`);
  }

  async list(business_id: string, item_id: string) {
    await this.assertItemInBusiness(this.prisma, business_id, item_id);
    return this.prisma.priceTier.findMany({
      where: { item_id, deleted_at: null },
      orderBy: [{ variant_id: "asc" }, { min_qty: "asc" }],
    });
  }

  // Tier mengganti harga jual — setiap perubahan dicatat di audit.
  create(business_id: string, item_id: string, dto: CreatePriceTierDto, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      const item = await this.assertItemInBusiness(tx, business_id, item_id);
      if (item.pricing_type === "open") {
        throw new BadRequestException("Produk dengan harga bebas tidak memakai harga grosir");
      }
      const variantId = dto.variant_id ?? null;
      if (variantId) {
        const variant = await tx.itemVariant.findFirst({
          where: { id: variantId, item_id, is_active: true, deleted_at: null },
          select: { id: true },
        });
        if (!variant) throw new NotFoundException("Varian tidak ditemukan");
      } else {
        // Kasir wajib memilih varian, jadi tier tanpa varian tidak akan pernah terpakai.
        const variants = await tx.itemVariant.count({ where: { item_id, is_active: true, deleted_at: null } });
        if (variants > 0) throw new BadRequestException("Pilih varian untuk harga grosir ini");
      }
      const data = {
        item_id,
        variant_id: variantId,
        min_qty: decimal(dto.min_qty),
        max_qty: dto.max_qty == null ? null : decimal(dto.max_qty),
      };
      await this.assertRange(tx, data);
      const tier = await tx.priceTier.create({ data: { ...data, price: decimal(dto.price) } });
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.CREATE_PRICE_TIER,
        entityType: "price_tier",
        entityId: tier.id,
        newValue: snapshot(tier),
        ip: actor.ip,
      });
      return tier;
    });
  }

  update(business_id: string, item_id: string, tierId: string, dto: UpdatePriceTierDto, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertItemInBusiness(tx, business_id, item_id);
      const before = await this.findTier(tx, item_id, tierId);
      const minQty = dto.min_qty == null ? before.min_qty : decimal(dto.min_qty);
      // null = tanpa batas atas, undefined = tidak diubah.
      const maxQty = dto.max_qty === undefined ? before.max_qty : dto.max_qty === null ? null : decimal(dto.max_qty);
      await this.assertRange(tx, { item_id, variant_id: before.variant_id, min_qty: minQty, max_qty: maxQty }, tierId);
      const tier = await tx.priceTier.update({
        where: { id: tierId },
        data: { min_qty: minQty, max_qty: maxQty, price: dto.price == null ? undefined : decimal(dto.price) },
      });
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.UPDATE_PRICE_TIER,
        entityType: "price_tier",
        entityId: tierId,
        oldValue: snapshot(before),
        newValue: snapshot(tier),
        ip: actor.ip,
      });
      return tier;
    });
  }

  softDelete(business_id: string, item_id: string, tierId: string, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertItemInBusiness(tx, business_id, item_id);
      const before = await this.findTier(tx, item_id, tierId);
      const tier = await tx.priceTier.update({ where: { id: tierId }, data: { deleted_at: new Date() } });
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.DELETE_PRICE_TIER,
        entityType: "price_tier",
        entityId: tierId,
        oldValue: snapshot(before),
        ip: actor.ip,
      });
      return tier;
    });
  }
}
