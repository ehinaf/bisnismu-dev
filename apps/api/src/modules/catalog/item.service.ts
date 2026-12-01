import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { CreateItemDto } from "./dto/create-item.dto";
import { UpdateItemDto } from "./dto/update-item.dto";

@Injectable()
export class ItemService {
  constructor(private readonly prisma: PrismaService) {}

  // variant_count / modifier_group_count memberi tahu layar kasir item mana
  // yang perlu dibuka pemilih opsinya sebelum masuk keranjang.
  async list(business_id: string) {
    const items = await this.prisma.item.findMany({
      where: { business_id, is_active: true, deleted_at: null },
      orderBy: { name: "asc" },
      include: {
        // Satuan untuk keranjang kasir: harga "/ kg" & barang timbangan dihitung satu.
        unit: { select: { symbol: true, allow_decimal: true } },
        _count: {
          select: {
            variants: { where: { is_active: true, deleted_at: null } },
            item_modifier_groups: { where: { modifier_group: { deleted_at: null } } },
          },
        },
        // Scan barcode varian di kasir langsung memasukkan varian itu ke keranjang.
        variants: {
          where: { is_active: true, deleted_at: null, barcode: { not: null } },
          select: { id: true, name: true, barcode: true, price_adjustment: true },
        },
      },
    });
    return items.map(({ _count, variants, ...item }) => ({
      ...item,
      variant_count: _count.variants,
      modifier_group_count: _count.item_modifier_groups,
      variant_barcodes: variants,
    }));
  }

  /** Pilihan untuk pemilih item di kasir: varian aktif + grup modifier terpasang beserta modifier aktifnya. */
  async posOptions(business_id: string, id: string) {
    const item = await this.prisma.item.findFirst({
      where: { id, business_id, is_active: true, deleted_at: null },
      select: {
        id: true,
        name: true,
        base_price: true,
        pricing_type: true,
        description: true,
        // Satuan untuk input jumlah di kasir: kg boleh desimal (3,5 kg), pcs tidak.
        unit: { select: { symbol: true, allow_decimal: true } },
        variants: {
          where: { is_active: true, deleted_at: null },
          select: { id: true, name: true, price_adjustment: true },
          orderBy: { name: "asc" },
        },
        item_modifier_groups: {
          where: { modifier_group: { deleted_at: null } },
          select: {
            modifier_group: {
              select: {
                id: true,
                name: true,
                selection_type: true,
                is_required: true,
                min_select: true,
                max_select: true,
                modifiers: {
                  where: { is_active: true },
                  select: { id: true, name: true, price_adjustment: true },
                  orderBy: { name: "asc" },
                },
              },
            },
          },
        },
      },
    });
    if (!item) throw new NotFoundException("Item tidak ditemukan");
    const { item_modifier_groups, ...rest } = item;
    return { ...rest, modifier_groups: item_modifier_groups.map((g) => g.modifier_group) };
  }

  async getOne(business_id: string, id: string) {
    const item = await this.prisma.item.findFirst({
      where: { id, business_id, deleted_at: null },
      include: { variants: { where: { deleted_at: null } } },
    });
    if (!item) throw new NotFoundException("Item tidak ditemukan");
    return item;
  }

  async create(business_id: string, dto: CreateItemDto) {
    this.assertCommission(dto.commission_type, dto.commission_value);
    await this.assertReferences(business_id, dto);
    const item = await this.prisma.item.create({ data: { ...dto, business_id } });

    // Item baru otomatis dapat baris inventory (stok 0) di semua outlet bisnis ini,
    // supaya langsung bisa dijual setelah stok diisi lewat modul inventory —
    // tanpa ini, penjualan pertama akan gagal dengan "stok belum terdaftar".
    if (item.track_stock) {
      const outlets = await this.prisma.outlet.findMany({ where: { business_id, deleted_at: null } });
      if (outlets.length > 0) {
        await this.prisma.inventory.createMany({
          data: outlets.map((outlet) => ({ outlet_id: outlet.id, item_id: item.id, quantity_on_hand: 0 })),
        });
      }
    }

    return item;
  }

  async update(business_id: string, id: string, dto: UpdateItemDto, actor: AuditActor | null = null) {
    const existing = await this.getOne(business_id, id);
    // Hanya referensi yang berubah: item lama di kategori yang sudah dihapus tetap bisa diedit.
    await this.assertReferences(business_id, {
      category_id: dto.category_id === existing.category_id ? undefined : dto.category_id,
      unit_id: dto.unit_id === existing.unit_id ? undefined : dto.unit_id,
    });
    const changed = (next: number | undefined, current: Prisma.Decimal) =>
      next !== undefined && !new Prisma.Decimal(next).equals(current);
    const priceChanged = changed(dto.base_price, existing.base_price) || changed(dto.cost_price, existing.cost_price);
    const commissionType = dto.commission_type === undefined ? existing.commission_type : dto.commission_type;
    this.assertCommission(commissionType, dto.commission_value ?? existing.commission_value);
    const commissionChanged = commissionType !== existing.commission_type || changed(dto.commission_value, existing.commission_value);
    if (!priceChanged && !commissionChanged) return this.prisma.item.update({ where: { id }, data: dto });

    // Ubah harga = aksi sensitif (CLAUDE.md #7): update & jejak audit dalam satu transaksi.
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.item.update({ where: { id }, data: dto });
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor?.userId ?? null,
        action: priceChanged ? AUDIT_ACTIONS.UPDATE_ITEM_PRICE : AUDIT_ACTIONS.UPDATE_ITEM_COMMISSION,
        entityType: "item",
        entityId: id,
        oldValue: this.auditedFields(existing),
        newValue: this.auditedFields(item),
        ip: actor?.ip,
      });
      return item;
    });
  }

  /** Kategori & satuan dari body harus milik bisnis ini (aturan multi-tenant). */
  private async assertReferences(business_id: string, { category_id, unit_id }: { category_id?: string | null; unit_id?: string | null }) {
    if (category_id) {
      const category = await this.prisma.category.findFirst({ where: { id: category_id, business_id, deleted_at: null }, select: { id: true } });
      if (!category) throw new NotFoundException("Kategori tidak ditemukan");
    }
    if (unit_id) {
      const unit = await this.prisma.unit.findFirst({ where: { id: unit_id, business_id }, select: { id: true } });
      if (!unit) throw new NotFoundException("Satuan tidak ditemukan");
    }
  }

  private assertCommission(type: string | null | undefined, value: number | Prisma.Decimal | undefined) {
    if (type === "percentage" && new Prisma.Decimal(value ?? 0).greaterThan(100)) {
      throw new BadRequestException("Komisi persen tidak boleh lebih dari 100");
    }
  }

  private auditedFields(item: { base_price: Prisma.Decimal; cost_price: Prisma.Decimal; commission_type: string | null; commission_value: Prisma.Decimal }) {
    return {
      base_price: item.base_price.toString(),
      cost_price: item.cost_price.toString(),
      commission_type: item.commission_type,
      commission_value: String(item.commission_value ?? 0),
    };
  }

  async softDelete(business_id: string, id: string) {
    await this.getOne(business_id, id);
    return this.prisma.item.update({
      where: { id },
      data: { deleted_at: new Date(), is_active: false },
    });
  }
}
