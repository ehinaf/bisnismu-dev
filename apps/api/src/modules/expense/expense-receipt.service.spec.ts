import { BadRequestException, NotFoundException } from "@nestjs/common";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Prisma } from "@bisnismu/db";
import { ExpenseReceiptService, MAX_RECEIPT_BYTES } from "./expense-receipt.service";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const actor = { userId: "user-1", ip: "127.0.0.1" };
const row = (receipt_url: string | null = null) => ({
  id: "exp-1",
  outlet_id: "outlet-1",
  category_id: null,
  category: null,
  amount: new Prisma.Decimal("1000"),
  expense_date: new Date("2026-10-23T00:00:00.000Z"),
  description: null,
  receipt_url,
  cash_movements: [],
  _count: { commission_entries: 0 },
});

describe("ExpenseReceiptService", () => {
  let dir: string;
  let prisma: { expense: { update: jest.Mock }; auditLog: { create: jest.Mock }; $transaction: jest.Mock };
  let expenses: { findRecord: jest.Mock };
  let service: ExpenseReceiptService;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "bisnismu-receipts-"));
    process.env.UPLOAD_DIR = dir;
    prisma = {
      expense: { update: jest.fn() },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn((run: (tx: unknown) => unknown) => run(prisma)),
    };
    expenses = { findRecord: jest.fn().mockResolvedValue(row()) };
    service = new ExpenseReceiptService(prisma as never, expenses as never);
  });

  afterEach(() => {
    delete process.env.UPLOAD_DIR;
    rmSync(dir, { recursive: true, force: true });
  });

  it("menyimpan nota di folder privat bisnis dan mencatat audit log", async () => {
    expenses.findRecord
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(row(".receipts/biz-1/x.png"));
    const result = await service.attach("biz-1", "exp-1", { buffer: PNG, size: PNG.length }, actor);

    expect(readdirSync(join(dir, ".receipts", "biz-1"))).toHaveLength(1);
    expect(prisma.expense.update.mock.calls[0][0].data.receipt_url).toMatch(/^\.receipts\/biz-1\/[0-9a-f-]{36}\.png$/);
    expect(prisma.auditLog.create.mock.calls[0][0].data.action).toBe("update_expense");
    expect(result).toMatchObject({ has_receipt: true });
  });

  it("menghapus nota hanya melepas tautannya; berkas bukti tetap ada", async () => {
    mkdirSync(join(dir, ".receipts", "biz-1"), { recursive: true });
    writeFileSync(join(dir, ".receipts", "biz-1", "lama.png"), PNG);
    expenses.findRecord.mockResolvedValueOnce(row(".receipts/biz-1/lama.png")).mockResolvedValueOnce(row());

    await service.remove("biz-1", "exp-1", actor);

    expect(prisma.expense.update).toHaveBeenCalledWith(expect.objectContaining({ data: { receipt_url: null } }));
    expect(existsSync(join(dir, ".receipts", "biz-1", "lama.png"))).toBe(true);
    expect(prisma.auditLog.create.mock.calls[0][0].data.old_value.receipt_url).toBe(".receipts/biz-1/lama.png");
  });

  it("menolak berkas bukan gambar, kosong, atau terlalu besar", async () => {
    const attach = (file?: { buffer: Buffer; size: number }) => service.attach("biz-1", "exp-1", file, actor);
    await expect(attach({ buffer: Buffer.from("%PDF-1.7"), size: 8 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(attach(undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(attach({ buffer: PNG, size: MAX_RECEIPT_BYTES + 1 })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.expense.update).not.toHaveBeenCalled();
  });

  it("tidak menulis berkas untuk pengeluaran bisnis lain", async () => {
    expenses.findRecord.mockRejectedValue(new NotFoundException());
    await expect(service.attach("biz-1", "exp-x", { buffer: PNG, size: PNG.length }, actor)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(existsSync(join(dir, ".receipts"))).toBe(false);
  });

  it("read() mengembalikan isi nota, dan menolak path di luar folder bisnisnya", async () => {
    mkdirSync(join(dir, ".receipts", "biz-1"), { recursive: true });
    mkdirSync(join(dir, ".receipts", "biz-2"), { recursive: true });
    writeFileSync(join(dir, ".receipts", "biz-1", "a.png"), PNG);
    writeFileSync(join(dir, ".receipts", "biz-2", "b.png"), PNG);

    expenses.findRecord.mockResolvedValueOnce(row(".receipts/biz-1/a.png"));
    await expect(service.read("biz-1", "exp-1")).resolves.toEqual({ buffer: PNG, contentType: "image/png" });

    expenses.findRecord.mockResolvedValueOnce(row(".receipts/biz-1/../biz-2/b.png"));
    await expect(service.read("biz-1", "exp-1")).rejects.toBeInstanceOf(NotFoundException);
  });
});
