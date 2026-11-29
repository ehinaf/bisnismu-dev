import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type Modifier } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { CreateModifierDto } from "./dto/create-modifier.dto";
import { UpdateModifierDto } from "./dto/update-modifier.dto";

const snapshot = (m: Modifier) => ({
  name: m.name,
  price_adjustment: m.price_adjustment.toString(),
  ingredient_item_id: m.ingredient_item_id,
  ingredient_qty: m.ingredient_qty?.toString() ?? null,
  is_active: m.is_active,
});

const decimal = (value: number) => new Prisma.Decimal(String(value));

@Injectable()
export class ModifierService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertGroupInBusiness(db: Prisma.TransactionClient, business_id: string, groupId: string) {
    const group = await db.modifierGroup.findFirst({ where: { id: groupId, business_id, deleted_at: null } });
    if (!group) throw new NotFoundException("Grup modifier tidak ditemukan");
    return group;
  }

  /** Penjualan memotong stok bahan ini, jadi harus milik usaha sendiri dan punya stok tanpa varian. */
  private async assertIngredient(db: Prisma.TransactionClient, business_id: string, itemId: string) {
    const item = await db.item.findFirst({
      where: { id: itemId, business_id, deleted_at: null },
      select: {
        track_stock: true,
        _count: { select: { variants: { where: { is_active: true, deleted_at: null } } } },
      },
    });
    if (!item) throw new NotFoundException("Bahan tidak ditemukan");
    if (!item.track_stock || item._count.variants > 0) {
      throw new BadRequestException("Bahan harus produk berstok tanpa varian");
    }
  }

  async list(business_id: string, groupId: string) {
    await this.assertGroupInBusiness(this.prisma, business_id, groupId);
    return this.prisma.modifier.findMany({ where: { modifier_group_id: groupId }, orderBy: { name: "asc" } });
  }

  // Harga modifier ikut harga jual — perubahannya dicatat di audit.
  create(business_id: string, groupId: string, dto: CreateModifierDto, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertGroupInBusiness(tx, business_id, groupId);
      const ingredientId = dto.ingredient_item_id ?? null;
      if (ingredientId) {
        if (dto.ingredient_qty == null) throw new BadRequestException("Isi jumlah bahan yang terpakai");
        await this.assertIngredient(tx, business_id, ingredientId);
      }
      const modifier = await tx.modifier.create({
        data: {
          modifier_group_id: groupId,
          name: dto.name,
          price_adjustment: dto.price_adjustment == null ? undefined : decimal(dto.price_adjustment),
          ingredient_item_id: ingredientId,
          ingredient_qty: ingredientId && dto.ingredient_qty != null ? decimal(dto.ingredient_qty) : null,
        },
      });
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.CREATE_MODIFIER,
        entityType: "modifier",
        entityId: modifier.id,
        newValue: snapshot(modifier),
        ip: actor.ip,
      });
      return modifier;
    });
  }

  update(business_id: string, groupId: string, modifierId: string, dto: UpdateModifierDto, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertGroupInBusiness(tx, business_id, groupId);
      const before = await tx.modifier.findFirst({ where: { id: modifierId, modifier_group_id: groupId } });
      if (!before) throw new NotFoundException("Modifier tidak ditemukan");

      // Bahan & jumlahnya satu paket: melepas bahan ikut menghapus jumlahnya.
      let ingredient: { ingredient_item_id: string | null; ingredient_qty: Prisma.Decimal | null } | undefined;
      if (dto.ingredient_item_id !== undefined || dto.ingredient_qty !== undefined) {
        const itemId = dto.ingredient_item_id === undefined ? before.ingredient_item_id : dto.ingredient_item_id;
        const qty =
          dto.ingredient_qty === undefined
            ? before.ingredient_qty
            : dto.ingredient_qty === null
              ? null
              : decimal(dto.ingredient_qty);
        if (itemId && !qty) throw new BadRequestException("Isi jumlah bahan yang terpakai");
        if (itemId && itemId !== before.ingredient_item_id) await this.assertIngredient(tx, business_id, itemId);
        ingredient = { ingredient_item_id: itemId, ingredient_qty: itemId ? qty : null };
      }

      const modifier = await tx.modifier.update({
        where: { id: modifierId },
        data: {
          name: dto.name ?? undefined,
          price_adjustment: dto.price_adjustment == null ? undefined : decimal(dto.price_adjustment),
          is_active: dto.is_active ?? undefined,
          ...ingredient,
        },
      });
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.UPDATE_MODIFIER,
        entityType: "modifier",
        entityId: modifierId,
        oldValue: snapshot(before),
        newValue: snapshot(modifier),
        ip: actor.ip,
      });
      return modifier;
    });
  }

  // Tidak ada delete: `modifiers` tidak punya kolom deleted_at di skema.
  // Nonaktifkan lewat update is_active=false.
}
