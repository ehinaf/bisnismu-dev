import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { ImportItemRowDto, ImportItemsDto } from "./dto/import-items.dto";

export type ImportRowStatus = "create" | "skip" | "error";

export interface ImportRowResult {
  line: number;
  name: string;
  status: ImportRowStatus;
  /** Alasan galat atau dilewati. */
  errors: string[];
  /** Tetap diimpor, tapi perlu dicek. */
  warnings: string[];
}

// Satuan yang wajar berisi pecahan (3,5 kg) — dibuat dengan allow_decimal.
const DECIMAL_UNITS = new Set(["kg", "g", "gr", "gram", "ons", "l", "lt", "liter", "ml", "m", "meter", "cm"]);
const IMPORT_TX = { maxWait: 10_000, timeout: 60_000 };

const key = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
const clean = (text: string | undefined) => {
  const value = text?.trim().replace(/\s+/g, " ");
  return value ? value : undefined;
};

/**
 * Impor katalog dari spreadsheet. Pratinjau (dry_run) dan impor sungguhan
 * memakai pemeriksaan yang sama; impor menulis semuanya dalam satu transaksi
 * (produk, kategori & satuan baru, baris stok, stok awal) atau tidak sama sekali.
 */
@Injectable()
export class ItemImportService {
  constructor(private readonly prisma: PrismaService) {}

  async import(business_id: string, actor: AuditActor, dto: ImportItemsDto) {
    if (dto.outlet_id) {
      const outlet = await this.prisma.outlet.findFirst({
        where: { id: dto.outlet_id, business_id, deleted_at: null },
        select: { id: true },
      });
      if (!outlet) throw new NotFoundException("Outlet tidak ditemukan");
    }

    const [items, categories, units] = await Promise.all([
      // SKU unik juga terhadap produk yang sudah dihapus (constraint DB).
      this.prisma.item.findMany({
        where: { business_id },
        select: { name: true, sku: true, barcode: true, deleted_at: true },
      }),
      this.prisma.category.findMany({ where: { business_id, deleted_at: null }, select: { id: true, name: true } }),
      this.prisma.unit.findMany({ where: { business_id }, select: { id: true, symbol: true } }),
    ]);
    const existingNames = new Set(items.filter((i) => !i.deleted_at).map((i) => key(i.name)));
    const existingSkus = new Set(items.flatMap((i) => (i.sku ? [key(i.sku)] : [])));
    const existingBarcodes = new Set(items.flatMap((i) => (i.barcode && !i.deleted_at ? [i.barcode.trim()] : [])));
    const categoryIds = new Map(categories.map((c) => [key(c.name), c.id]));
    const unitIds = new Map(units.map((u) => [key(u.symbol), u.id]));

    const results = this.check(dto, { existingNames, existingSkus, existingBarcodes });
    const toCreate = dto.rows.filter((_, i) => results[i].status === "create");
    const newCategories = [...new Map(toCreate.flatMap((r) => (clean(r.category) && !categoryIds.has(key(r.category!)) ? [[key(r.category!), clean(r.category)!]] : []))).values()];
    const newUnits = [...new Map(toCreate.flatMap((r) => (clean(r.unit) && !unitIds.has(key(r.unit!)) ? [[key(r.unit!), clean(r.unit)!]] : []))).values()];
    const count = (status: ImportRowStatus) => results.filter((r) => r.status === status).length;
    const summary = {
      rows: results,
      create: count("create"),
      skip: count("skip"),
      error: count("error"),
      new_categories: newCategories,
      new_units: newUnits,
    };

    if (dto.dry_run) return { ...summary, imported: 0 };
    if (summary.error > 0) {
      throw new BadRequestException(`Masih ada ${summary.error} baris bermasalah. Perbaiki dulu di pratinjau.`);
    }
    if (summary.create === 0) throw new BadRequestException("Tidak ada produk baru untuk diimpor");

    const imported = await this.prisma.$transaction(async (tx) => {
      if (newCategories.length > 0) {
        const created = await tx.category.createManyAndReturn({
          data: newCategories.map((name) => ({ business_id, name })),
          select: { id: true, name: true },
        });
        for (const c of created) categoryIds.set(key(c.name), c.id);
      }
      if (newUnits.length > 0) {
        const created = await tx.unit.createManyAndReturn({
          data: newUnits.map((symbol) => ({
            business_id,
            name: symbol,
            symbol,
            allow_decimal: DECIMAL_UNITS.has(key(symbol)),
          })),
          select: { id: true, symbol: true },
        });
        for (const u of created) unitIds.set(key(u.symbol), u.id);
      }

      const createdItems = await tx.item.createManyAndReturn({
        data: toCreate.map((row) => this.itemData(business_id, row, categoryIds, unitIds)),
        select: { id: true, name: true, track_stock: true },
      });
      // Nama unik di dalam impor (dicek di atas), jadi aman dipakai memetakan hasil.
      const rowByName = new Map(toCreate.map((r) => [key(r.name), r]));

      const outlets = await tx.outlet.findMany({ where: { business_id, deleted_at: null }, select: { id: true } });
      const stocked = createdItems.filter((i) => i.track_stock);
      const inventory = stocked.length && outlets.length
        ? await tx.inventory.createManyAndReturn({
            data: stocked.flatMap((item) => {
              const row = rowByName.get(key(item.name))!;
              return outlets.map((outlet) => {
                const opening = outlet.id === dto.outlet_id && row.stock ? new Prisma.Decimal(row.stock) : null;
                return {
                  outlet_id: outlet.id,
                  item_id: item.id,
                  quantity_on_hand: opening ?? 0,
                  reorder_level: row.reorder_level ? new Prisma.Decimal(row.reorder_level) : 0,
                  // Stok awal dinilai dengan harga modal supaya HPP penjualan pertama benar.
                  avg_cost: opening && row.cost ? new Prisma.Decimal(row.cost) : 0,
                };
              });
            }),
            select: { id: true, item_id: true, outlet_id: true, quantity_on_hand: true, avg_cost: true },
          })
        : [];

      const openings = inventory.filter((row) => row.outlet_id === dto.outlet_id && row.quantity_on_hand.greaterThan(0));
      if (openings.length > 0) {
        await tx.stockMovement.createMany({
          data: openings.map((row) => ({
            inventory_id: row.id,
            movement_type: "adjustment" as const,
            quantity: row.quantity_on_hand,
            unit_cost: row.avg_cost.greaterThan(0) ? row.avg_cost : null,
            reference_type: "import",
            notes: "Stok awal (impor)",
            created_by: actor.userId,
          })),
        });
      }

      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.IMPORT_ITEMS,
        entityType: "item",
        newValue: {
          created: createdItems.length,
          skipped: summary.skip,
          opening_stock_lines: openings.length,
          ...(dto.outlet_id ? { outlet_id: dto.outlet_id } : {}),
          new_categories: newCategories,
          new_units: newUnits,
        },
        ip: actor.ip,
      });
      return createdItems.length;
    }, IMPORT_TX);

    return { ...summary, imported };
  }

  /** Pemeriksaan per baris — dipakai pratinjau dan impor sungguhan. */
  private check(
    dto: ImportItemsDto,
    existing: { existingNames: Set<string>; existingSkus: Set<string>; existingBarcodes: Set<string> },
  ): ImportRowResult[] {
    const firstName = new Map<string, number>();
    const firstSku = new Map<string, number>();
    const firstBarcode = new Map<string, number>();

    return dto.rows.map((row) => {
      const errors: string[] = [];
      const warnings: string[] = [];
      const name = clean(row.name) ?? "";
      const nameKey = key(name);
      const type = row.type ?? "product";

      // Produk yang sudah ada tidak ditimpa — dilewati (bukan galat), jadi file
      // yang sama boleh diimpor ulang setelah menambah baris baru.
      const exists = name !== "" && existing.existingNames.has(nameKey);

      if (!name) errors.push("Nama wajib diisi");
      const sameName = firstName.get(nameKey);
      if (name && sameName !== undefined && !exists) errors.push(`Nama sama dengan baris ${sameName}`);
      else if (name) firstName.set(nameKey, row.line);

      const sku = clean(row.sku);
      if (sku) {
        const sameSku = firstSku.get(key(sku));
        if (existing.existingSkus.has(key(sku))) {
          if (!exists) errors.push(`SKU ${sku} sudah dipakai produk lain`);
        } else if (sameSku !== undefined) errors.push(`SKU sama dengan baris ${sameSku}`);
        else firstSku.set(key(sku), row.line);
      }
      const barcode = row.barcode?.trim();
      if (barcode) {
        const sameBarcode = firstBarcode.get(barcode);
        if (existing.existingBarcodes.has(barcode)) {
          if (!exists) errors.push(`Barcode ${barcode} sudah dipakai produk lain`);
        } else if (sameBarcode !== undefined) errors.push(`Barcode sama dengan baris ${sameBarcode}`);
        else firstBarcode.set(barcode, row.line);
      }

      const stock = row.stock ? new Prisma.Decimal(row.stock) : null;
      if (stock?.greaterThan(0)) {
        if (type === "service") warnings.push("Jasa tidak memakai stok — stok awal diabaikan");
        else if (!dto.outlet_id && !exists) errors.push("Pilih outlet untuk stok awal");
      }
      if (row.cost && new Prisma.Decimal(row.cost).greaterThan(new Prisma.Decimal(row.price))) {
        warnings.push("Harga modal lebih besar dari harga jual");
      }
      if (new Prisma.Decimal(row.price).isZero() && type !== "ingredient") {
        warnings.push("Harga jual Rp0");
      }

      if (errors.length > 0) return { line: row.line, name, status: "error", errors, warnings };
      if (exists) return { line: row.line, name, status: "skip", errors, warnings: ["Sudah ada di katalog — dilewati"] };
      return { line: row.line, name, status: "create", errors, warnings };
    });
  }

  private itemData(
    business_id: string,
    row: ImportItemRowDto,
    categoryIds: Map<string, string>,
    unitIds: Map<string, string>,
  ): Prisma.ItemCreateManyInput {
    const type = row.type ?? "product";
    return {
      business_id,
      name: clean(row.name)!,
      sku: clean(row.sku) ?? null,
      barcode: row.barcode?.trim() || null,
      category_id: row.category && clean(row.category) ? (categoryIds.get(key(row.category)) ?? null) : null,
      unit_id: row.unit && clean(row.unit) ? (unitIds.get(key(row.unit)) ?? null) : null,
      item_type: type,
      base_price: new Prisma.Decimal(row.price),
      cost_price: row.cost ? new Prisma.Decimal(row.cost) : 0,
      track_stock: type !== "service",
    };
  }
}
