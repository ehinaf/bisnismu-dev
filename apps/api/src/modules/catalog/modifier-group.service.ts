import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { modifier_selection_type, type ModifierGroup } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { CreateModifierGroupDto } from "./dto/create-modifier-group.dto";
import { UpdateModifierGroupDto } from "./dto/update-modifier-group.dto";

interface SelectionRules {
  selection_type: modifier_selection_type;
  is_required: boolean;
  min_select: number;
  max_select: number;
}

/**
 * Aturan pilihan yang konsisten dengan mesin penjualan: pilih satu = maksimal 1;
 * grup opsional tidak punya minimum; grup wajib minimal 1 dan tidak melebihi maksimum.
 */
export function normalizeSelectionRules(rules: SelectionRules): SelectionRules {
  const single = rules.selection_type === "single";
  const max_select = single ? 1 : rules.max_select;
  const min_select = !rules.is_required ? 0 : single ? 1 : Math.max(rules.min_select, 1);
  if (min_select > max_select) {
    throw new BadRequestException("Minimal pilihan tidak boleh melebihi maksimal pilihan");
  }
  return { selection_type: rules.selection_type, is_required: rules.is_required, min_select, max_select };
}

const snapshot = (g: ModifierGroup) => ({
  name: g.name,
  selection_type: g.selection_type,
  is_required: g.is_required,
  min_select: g.min_select,
  max_select: g.max_select,
});

// Jumlah produk (belum dihapus) yang memakai grup — ditampilkan sebelum mengubah/menghapus.
// item_modifier_groups: produk aktif pemakai grup, untuk ditampilkan & dipilih di halaman Modifier.
const GROUP_INCLUDE = {
  modifiers: { orderBy: { name: "asc" } },
  item_modifier_groups: { where: { item: { deleted_at: null, is_active: true } }, select: { item_id: true } },
  _count: { select: { item_modifier_groups: { where: { item: { deleted_at: null, is_active: true } } } } },
} as const;

@Injectable()
export class ModifierGroupService {
  constructor(private readonly prisma: PrismaService) {}

  list(business_id: string) {
    return this.prisma.modifierGroup.findMany({
      where: { business_id, deleted_at: null },
      include: GROUP_INCLUDE,
      orderBy: { name: "asc" },
    });
  }

  async getOne(business_id: string, id: string) {
    const group = await this.prisma.modifierGroup.findFirst({
      where: { id, business_id, deleted_at: null },
      include: GROUP_INCLUDE,
    });
    if (!group) throw new NotFoundException("Grup modifier tidak ditemukan");
    return group;
  }

  create(business_id: string, dto: CreateModifierGroupDto, actor: AuditActor) {
    const rules = normalizeSelectionRules({
      selection_type: dto.selection_type ?? "single",
      is_required: dto.is_required ?? false,
      min_select: dto.min_select ?? 0,
      max_select: dto.max_select ?? 1,
    });
    return this.prisma.$transaction(async (tx) => {
      const group = await tx.modifierGroup.create({ data: { business_id, name: dto.name, ...rules } });
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.CREATE_MODIFIER_GROUP,
        entityType: "modifier_group",
        entityId: group.id,
        newValue: snapshot(group),
        ip: actor.ip,
      });
      return group;
    });
  }

  update(business_id: string, id: string, dto: UpdateModifierGroupDto, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.modifierGroup.findFirst({ where: { id, business_id, deleted_at: null } });
      if (!before) throw new NotFoundException("Grup modifier tidak ditemukan");
      const touchesRules = [dto.selection_type, dto.is_required, dto.min_select, dto.max_select].some((v) => v != null);
      const rules = touchesRules
        ? normalizeSelectionRules({
            selection_type: dto.selection_type ?? before.selection_type,
            is_required: dto.is_required ?? before.is_required,
            min_select: dto.min_select ?? before.min_select,
            max_select: dto.max_select ?? before.max_select,
          })
        : {};
      const group = await tx.modifierGroup.update({ where: { id }, data: { name: dto.name ?? undefined, ...rules } });
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.UPDATE_MODIFIER_GROUP,
        entityType: "modifier_group",
        entityId: id,
        oldValue: snapshot(before),
        newValue: snapshot(group),
        ip: actor.ip,
      });
      return group;
    });
  }

  softDelete(business_id: string, id: string, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.modifierGroup.findFirst({ where: { id, business_id, deleted_at: null } });
      if (!before) throw new NotFoundException("Grup modifier tidak ditemukan");
      const group = await tx.modifierGroup.update({ where: { id }, data: { deleted_at: new Date() } });
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.DELETE_MODIFIER_GROUP,
        entityType: "modifier_group",
        entityId: id,
        oldValue: snapshot(before),
        ip: actor.ip,
      });
      return group;
    });
  }
}
