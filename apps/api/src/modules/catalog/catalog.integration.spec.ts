/** Referensi katalog lintas bisnis & kesalahan Prisma — butuh Postgres nyata (`pnpm test:integration`). */
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { toHttpException } from "../../common/filters/prisma-exception.filter";
import { CategoryService } from "./category.service";
import { ItemService } from "./item.service";

describe("Katalog (integration)", () => {
  let prisma: PrismaService;
  let categories: CategoryService;
  let items: ItemService;
  let mine: string;
  let other: string;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    categories = new CategoryService(prisma);
    items = new ItemService(prisma);
    mine = (await prisma.business.create({ data: { name: `Katalog A ${Date.now()}` } })).id;
    other = (await prisma.business.create({ data: { name: `Katalog B ${Date.now()}` } })).id;
  });

  afterAll(async () => {
    await prisma.item.deleteMany({ where: { business_id: { in: [mine, other] } } });
    await prisma.business.deleteMany({ where: { id: { in: [mine, other] } } });
    await prisma.$disconnect();
  });

  it("item menolak kategori & satuan milik bisnis lain, saat dibuat maupun diubah", async () => {
    const category = await categories.create(other, { name: "Rahasia" });
    const unit = await prisma.unit.create({ data: { business_id: other, name: "Pcs", symbol: "pcs" } });
    const base = { name: "Kopi", base_price: 10000, track_stock: false };

    await expect(items.create(mine, { ...base, category_id: category.id })).rejects.toThrow(NotFoundException);
    await expect(items.create(mine, { ...base, unit_id: unit.id })).rejects.toThrow(NotFoundException);
    const item = await items.create(mine, base);
    await expect(items.update(mine, item.id, { category_id: category.id })).rejects.toThrow(NotFoundException);
    await expect(items.update(mine, item.id, { unit_id: unit.id })).rejects.toThrow(NotFoundException);
  });

  it("item di kategori yang sudah dihapus tetap bisa diedit dengan kategori yang sama", async () => {
    const category = await categories.create(mine, { name: "Lama" });
    const item = await items.create(mine, { name: "Teh", base_price: 5000, track_stock: false, category_id: category.id });
    await categories.softDelete(mine, category.id);
    await expect(items.update(mine, item.id, { name: "Teh Manis", category_id: category.id })).resolves.toMatchObject({ name: "Teh Manis" });
  });

  it("induk kategori: bukan milik bisnis lain, diri sendiri, atau keturunannya", async () => {
    const foreign = await categories.create(other, { name: "Asing" });
    const root = await categories.create(mine, { name: "Minuman" });
    const child = await categories.create(mine, { name: "Kopi", parent_id: root.id });
    const grandchild = await categories.create(mine, { name: "Kopi Susu", parent_id: child.id });

    await expect(categories.create(mine, { name: "X", parent_id: foreign.id })).rejects.toThrow(NotFoundException);
    await expect(categories.update(mine, root.id, { parent_id: foreign.id })).rejects.toThrow(NotFoundException);
    await expect(categories.update(mine, root.id, { parent_id: root.id })).rejects.toThrow(BadRequestException);
    await expect(categories.update(mine, root.id, { parent_id: grandchild.id })).rejects.toThrow(BadRequestException);
    await expect(categories.update(mine, grandchild.id, { parent_id: root.id })).resolves.toMatchObject({ parent_id: root.id });
  });

  it("SKU ganda dari database nyata dipetakan ke 409 berbahasa Indonesia", async () => {
    await items.create(mine, { name: "A", base_price: 1, track_stock: false, sku: "GANDA" });
    const error = await items.create(mine, { name: "B", base_price: 1, track_stock: false, sku: "GANDA" }).catch((e) => e);
    expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect(toHttpException(error)?.message).toMatch(/^SKU sudah dipakai/);
  });
});
