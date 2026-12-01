import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { CreateCategoryDto } from "./dto/create-category.dto";
import { UpdateCategoryDto } from "./dto/update-category.dto";

@Injectable()
export class CategoryService {
  constructor(private readonly prisma: PrismaService) {}

  list(business_id: string) {
    return this.prisma.category.findMany({
      where: { business_id, deleted_at: null },
      orderBy: { sort_order: "asc" },
    });
  }

  async getOne(business_id: string, id: string) {
    const category = await this.prisma.category.findFirst({ where: { id, business_id, deleted_at: null } });
    if (!category) throw new NotFoundException("Kategori tidak ditemukan");
    return category;
  }

  async create(business_id: string, dto: CreateCategoryDto) {
    if (dto.parent_id) await this.assertParent(business_id, dto.parent_id);
    return this.prisma.category.create({ data: { ...dto, business_id } });
  }

  async update(business_id: string, id: string, dto: UpdateCategoryDto) {
    const existing = await this.getOne(business_id, id);
    if (dto.parent_id && dto.parent_id !== existing.parent_id) await this.assertParent(business_id, dto.parent_id, id);
    return this.prisma.category.update({ where: { id }, data: dto });
  }

  /**
   * Induk harus kategori aktif milik bisnis ini, dan rantai induknya tidak boleh
   * kembali ke kategori yang sedang diubah (lingkaran).
   */
  private async assertParent(business_id: string, parentId: string, categoryId?: string) {
    const parent = await this.getOne(business_id, parentId);
    const seen = new Set<string>();
    for (let node: { id: string; parent_id: string | null } | null = parent; node && !seen.has(node.id); ) {
      if (node.id === categoryId) throw new BadRequestException("Induk kategori tidak boleh dirinya sendiri atau sub-kategorinya");
      seen.add(node.id);
      node = node.parent_id
        ? await this.prisma.category.findFirst({ where: { id: node.parent_id, business_id }, select: { id: true, parent_id: true } })
        : null;
    }
  }

  async softDelete(business_id: string, id: string) {
    await this.getOne(business_id, id);
    return this.prisma.category.update({
      where: { id },
      data: { deleted_at: new Date(), is_active: false },
    });
  }
}
