import { Test } from "@nestjs/testing";
import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { ItemImportService } from "./item-import.service";
import type { ImportItemRowDto } from "./dto/import-items.dto";

const OUTLET = "11111111-1111-4111-8111-111111111111";
const OTHER_OUTLET = "22222222-2222-4222-8222-222222222222";
const actor = { userId: "user-1", ip: null };

describe("ItemImportService", () => {
  let service: ItemImportService;
  let prisma: any;
  let tx: any;

  const row = (line: number, patch: Partial<ImportItemRowDto> = {}): ImportItemRowDto => ({
    line,
    name: `Produk ${line}`,
    price: "10000",
    ...patch,
  });

  beforeEach(async () => {
    let seq = 0;
    tx = {
      category: {
        createManyAndReturn: jest.fn(({ data }) => data.map((c: any) => ({ id: `cat-${c.name}`, name: c.name }))),
      },
      unit: {
        createManyAndReturn: jest.fn(({ data }) => data.map((u: any) => ({ id: `unit-${u.symbol}`, symbol: u.symbol }))),
      },
      item: {
        createManyAndReturn: jest.fn(({ data }) =>
          data.map((i: any) => ({ id: `item-${++seq}`, name: i.name, track_stock: i.track_stock })),
        ),
      },
      outlet: { findMany: jest.fn().mockResolvedValue([{ id: OUTLET }, { id: OTHER_OUTLET }]) },
      inventory: {
        createManyAndReturn: jest.fn(({ data }) =>
          data.map((r: any, i: number) => ({
            id: `inv-${i}`,
            item_id: r.item_id,
            outlet_id: r.outlet_id,
            quantity_on_hand: new Prisma.Decimal(r.quantity_on_hand),
            avg_cost: new Prisma.Decimal(r.avg_cost),
          })),
        ),
      },
      stockMovement: { createMany: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    prisma = {
      outlet: { findFirst: jest.fn().mockResolvedValue({ id: OUTLET }) },
      item: {
        findMany: jest.fn().mockResolvedValue([
          { name: "Kopi Susu", sku: "KS-01", barcode: "899000", deleted_at: null },
          { name: "Lama", sku: "OLD-1", barcode: "111", deleted_at: new Date() },
        ]),
      },
      category: { findMany: jest.fn().mockResolvedValue([{ id: "cat-minuman", name: "Minuman" }]) },
      unit: { findMany: jest.fn().mockResolvedValue([{ id: "unit-pcs", symbol: "pcs" }]) },
      $transaction: jest.fn((fn: (t: unknown) => unknown) => fn(tx)),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [ItemImportService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(ItemImportService);
  });

  it("pratinjau menandai baris baru, yang sudah ada, dan yang bermasalah tanpa menulis", async () => {
    const result = await service.import("biz-1", actor, {
      dry_run: true,
      rows: [
        row(2, { name: "Teh Manis", category: "minuman" }),
        row(3, { name: "  kopi  SUSU " }),
        row(4, { name: "Roti", sku: "ks-01" }),
        row(5, { name: "Roti Bakar", sku: "OLD-1" }),
        row(6, { name: "teh manis" }),
        row(7, { name: "Keju", barcode: "899000" }),
        row(8, { name: "Gula", stock: "0" }),
      ],
    });
    expect(result.rows.map((r) => r.status)).toEqual(["create", "skip", "error", "error", "error", "error", "create"]);
    expect(result.rows[2].errors[0]).toMatch(/SKU ks-01 sudah dipakai/);
    // SKU produk yang sudah dihapus tetap terkunci oleh constraint DB.
    expect(result.rows[3].errors[0]).toMatch(/SKU OLD-1/);
    expect(result.rows[4].errors[0]).toBe("Nama sama dengan baris 2");
    expect(result.rows[5].errors[0]).toMatch(/Barcode 899000/);
    expect(result).toMatchObject({ create: 2, skip: 1, error: 4, new_categories: [], imported: 0 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("impor ulang file yang sama melewati produk lama walau SKU/barcode/stoknya ikut", async () => {
    const result = await service.import("biz-1", actor, {
      dry_run: true,
      rows: [
        row(2, { name: "Kopi Susu", sku: "KS-01", barcode: "899000", stock: "4" }),
        row(3, { name: "Baru" }),
        row(4, { name: "kopi susu" }),
      ],
    });
    expect(result.rows[0]).toMatchObject({ status: "skip", errors: [], warnings: ["Sudah ada di katalog — dilewati"] });
    expect(result.rows[2].status).toBe("skip");
    expect(result).toMatchObject({ create: 1, skip: 2, error: 0 });
  });

  it("stok awal tanpa outlet adalah galat; jasa mengabaikan stok dengan peringatan", async () => {
    const result = await service.import("biz-1", actor, {
      dry_run: true,
      rows: [row(2, { stock: "3" }), row(3, { type: "service", stock: "3" }), row(4, { cost: "20000" })],
    });
    expect(result.rows[0].errors).toEqual(["Pilih outlet untuk stok awal"]);
    expect(result.rows[1]).toMatchObject({ status: "create", warnings: ["Jasa tidak memakai stok — stok awal diabaikan"] });
    expect(result.rows[2].warnings).toEqual(["Harga modal lebih besar dari harga jual"]);
  });

  it("menolak impor sungguhan selama masih ada baris bermasalah", async () => {
    await expect(
      service.import("biz-1", actor, { rows: [row(2), row(3, { name: "Produk 2" })] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("membuat kategori/satuan baru, produk, baris stok semua outlet, stok awal & satu jejak audit", async () => {
    const result = await service.import("biz-1", actor, {
      outlet_id: OUTLET,
      rows: [
        row(2, { name: "Beras", category: "Sembako", unit: "kg", price: "15000", cost: "12000", stock: "25.5", reorder_level: "5" }),
        row(3, { name: "Potong Rambut", type: "service", category: "minuman", price: "30000" }),
        row(4, { name: "Kopi Susu" }),
      ],
    });

    expect(result).toMatchObject({ create: 2, skip: 1, imported: 2, new_categories: ["Sembako"], new_units: ["kg"] });
    expect(tx.unit.createManyAndReturn.mock.calls[0][0].data[0]).toMatchObject({ symbol: "kg", allow_decimal: true });

    const items = tx.item.createManyAndReturn.mock.calls[0][0].data;
    expect(items[0]).toMatchObject({
      business_id: "biz-1",
      name: "Beras",
      category_id: "cat-Sembako",
      unit_id: "unit-kg",
      track_stock: true,
    });
    expect(items[0].base_price).toEqual(new Prisma.Decimal("15000"));
    // Kategori lama dicocokkan tanpa peduli huruf besar/kecil; jasa tanpa stok.
    expect(items[1]).toMatchObject({ category_id: "cat-minuman", item_type: "service", track_stock: false });

    // Hanya barang berstok yang dapat baris inventory — di semua outlet; stok awal hanya di outlet terpilih.
    const inventory = tx.inventory.createManyAndReturn.mock.calls[0][0].data;
    expect(inventory).toHaveLength(2);
    const chosen = inventory.find((r: any) => r.outlet_id === OUTLET);
    const other = inventory.find((r: any) => r.outlet_id === OTHER_OUTLET);
    expect(chosen.quantity_on_hand).toEqual(new Prisma.Decimal("25.5"));
    expect(chosen.avg_cost).toEqual(new Prisma.Decimal("12000"));
    expect(other).toMatchObject({ quantity_on_hand: 0, avg_cost: 0 });
    expect(other.reorder_level).toEqual(new Prisma.Decimal("5"));

    const movements = tx.stockMovement.createMany.mock.calls[0][0].data;
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({ movement_type: "adjustment", reference_type: "import", created_by: "user-1" });
    expect(movements[0].quantity).toEqual(new Prisma.Decimal("25.5"));

    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
    expect(tx.auditLog.create.mock.calls[0][0].data).toMatchObject({
      business_id: "biz-1",
      action: "import_items",
      new_value: expect.objectContaining({ created: 2, skipped: 1, opening_stock_lines: 1 }),
    });
  });
});
