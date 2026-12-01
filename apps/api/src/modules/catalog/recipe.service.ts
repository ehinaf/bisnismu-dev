import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog } from "../../common/audit/audit-log";
import { SetBundleComponentsDto } from "./dto/set-bundle-components.dto";
import { SetRecipeDto } from "./dto/set-recipe.dto";

@Injectable()
export class RecipeService {
  constructor(private readonly prisma: PrismaService) {}

  async listRecipe(businessId: string, itemId: string) {
    await this.assertItem(businessId, itemId);
    return this.prisma.recipe.findMany({
      where: { item_id: itemId },
      include: { ingredient_item: { select: { id: true, name: true, item_type: true, unit: { select: { symbol: true } } } }, variant: true },
      orderBy: [{ ingredient_item_id: "asc" }, { variant_id: "asc" }],
    });
  }

  async setRecipe(businessId: string, itemId: string, dto: SetRecipeDto, userId: string) {
    const item = await this.assertItem(businessId, itemId);
    if (item.item_type === "bundle") throw new BadRequestException("Paket menggunakan daftar komponen bundle");
    if (dto.lines.some((line) => line.ingredient_item_id === itemId)) {
      throw new BadRequestException("Item tidak dapat menjadi bahan resepnya sendiri");
    }

    await this.assertItemsAndVariants(businessId, dto.lines.map((line) => ({ itemId: line.ingredient_item_id })));
    await this.assertStockedIngredients(businessId, dto.lines.map((line) => line.ingredient_item_id));
    for (const variantId of new Set(dto.lines.map((line) => line.variant_id).filter((id): id is string => !!id))) {
      const variant = await this.prisma.itemVariant.findFirst({
        where: { id: variantId, item_id: itemId, deleted_at: null },
        select: { id: true },
      });
      if (!variant) throw new NotFoundException("Varian produk resep tidak ditemukan");
    }

    return this.prisma.$transaction(async (tx) => {
      const previous = await tx.recipe.findMany({ where: { item_id: itemId } });
      await tx.recipe.deleteMany({ where: { item_id: itemId } });
      if (dto.lines.length > 0) {
        await tx.recipe.createMany({
          data: dto.lines.map((line) => ({
            item_id: itemId,
            ingredient_item_id: line.ingredient_item_id,
            variant_id: line.variant_id ?? null,
            quantity_used: new Prisma.Decimal(String(line.quantity_used)),
          })),
        });
      }
      await writeAuditLog(tx, {
        businessId,
        userId,
        action: AUDIT_ACTIONS.SET_ITEM_RECIPE,
        entityType: "item",
        entityId: itemId,
        oldValue: previous.map((line) => ({ ingredient_item_id: line.ingredient_item_id, variant_id: line.variant_id, quantity_used: line.quantity_used.toString() })),
        newValue: dto.lines.map((line) => ({ ingredient_item_id: line.ingredient_item_id, variant_id: line.variant_id ?? null, quantity_used: String(line.quantity_used) })),
      });
      return tx.recipe.findMany({
        where: { item_id: itemId },
        include: { ingredient_item: { select: { id: true, name: true, item_type: true, unit: { select: { symbol: true } } } }, variant: true },
        orderBy: [{ ingredient_item_id: "asc" }, { variant_id: "asc" }],
      });
    });
  }

  async listBundleComponents(businessId: string, itemId: string) {
    await this.assertBundle(businessId, itemId);
    return this.prisma.bundleComponent.findMany({
      where: { bundle_item_id: itemId },
      include: { component_item: { select: { id: true, name: true, item_type: true, unit: { select: { symbol: true } } } }, component_variant: true },
      orderBy: [{ component_item_id: "asc" }, { component_variant_id: "asc" }],
    });
  }

  async setBundleComponents(businessId: string, itemId: string, dto: SetBundleComponentsDto, userId: string) {
    await this.assertBundle(businessId, itemId);
    if (dto.components.some((component) => component.component_item_id === itemId)) {
      throw new BadRequestException("Paket tidak dapat memuat dirinya sendiri");
    }

    await this.assertItemsAndVariants(
      businessId,
      dto.components.map((component) => ({ itemId: component.component_item_id, variantId: component.variant_id })),
    );

    return this.prisma.$transaction(async (tx) => {
      const previous = await tx.bundleComponent.findMany({ where: { bundle_item_id: itemId } });
      await tx.bundleComponent.deleteMany({ where: { bundle_item_id: itemId } });
      if (dto.components.length > 0) {
        await tx.bundleComponent.createMany({
          data: dto.components.map((component) => ({
            bundle_item_id: itemId,
            component_item_id: component.component_item_id,
            component_variant_id: component.variant_id ?? null,
            quantity: new Prisma.Decimal(String(component.quantity)),
          })),
        });
      }
      await writeAuditLog(tx, {
        businessId,
        userId,
        action: AUDIT_ACTIONS.SET_BUNDLE_COMPONENTS,
        entityType: "item",
        entityId: itemId,
        oldValue: previous.map((component) => ({ component_item_id: component.component_item_id, variant_id: component.component_variant_id, quantity: component.quantity.toString() })),
        newValue: dto.components.map((component) => ({ component_item_id: component.component_item_id, variant_id: component.variant_id ?? null, quantity: String(component.quantity) })),
      });
      return tx.bundleComponent.findMany({
        where: { bundle_item_id: itemId },
        include: { component_item: { select: { id: true, name: true, item_type: true, unit: { select: { symbol: true } } } }, component_variant: true },
        orderBy: [{ component_item_id: "asc" }, { component_variant_id: "asc" }],
      });
    });
  }

  private async assertItem(businessId: string, itemId: string) {
    const item = await this.prisma.item.findFirst({ where: { id: itemId, business_id: businessId, deleted_at: null } });
    if (!item) throw new NotFoundException("Item tidak ditemukan");
    return item;
  }

  private async assertBundle(businessId: string, itemId: string) {
    const item = await this.assertItem(businessId, itemId);
    if (item.item_type !== "bundle") throw new BadRequestException("Item ini bukan paket/bundle");
    return item;
  }

  /** Penjualan memotong stok tiap bahan, jadi bahan harus berstok tanpa varian (sama dengan modifier). */
  private async assertStockedIngredients(businessId: string, ids: string[]) {
    if (ids.length === 0) return;
    const invalid = await this.prisma.item.findFirst({
      where: {
        id: { in: ids },
        business_id: businessId,
        OR: [{ track_stock: false }, { variants: { some: { is_active: true, deleted_at: null } } }],
      },
      select: { name: true },
    });
    if (invalid) throw new BadRequestException(`Bahan "${invalid.name}" harus produk berstok tanpa varian`);
  }

  private async assertItemsAndVariants(businessId: string, targets: Array<{ itemId: string; variantId?: string | null }>) {
    const ids = [...new Set(targets.map((target) => target.itemId))];
    if (ids.length === 0) return;
    const items = await this.prisma.item.findMany({
      where: { id: { in: ids }, business_id: businessId, deleted_at: null },
      select: { id: true },
    });
    if (items.length !== ids.length) throw new NotFoundException("Sebagian item komponen tidak ditemukan");

    const variants = targets.filter((target) => target.variantId);
    for (const target of variants) {
      const variant = await this.prisma.itemVariant.findFirst({
        where: { id: target.variantId!, item_id: target.itemId, deleted_at: null },
        select: { id: true },
      });
      if (!variant) throw new NotFoundException("Varian komponen tidak ditemukan");
    }
  }
}
