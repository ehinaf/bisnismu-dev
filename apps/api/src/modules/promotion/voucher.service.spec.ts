import { Test } from "@nestjs/testing";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { VoucherService } from "./voucher.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("VoucherService", () => {
  let service: VoucherService;
  let prisma: {
    voucher: { findMany: jest.Mock; findFirst: jest.Mock; findUnique: jest.Mock; create: jest.Mock; update: jest.Mock };
    business: { findUnique: jest.Mock };
    auditLog: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  const actor = { userId: "user-1" };
  const row = {
    id: "v-1",
    code: "HEMAT10",
    discount_type: "percentage",
    value: new Prisma.Decimal(10),
    min_purchase: new Prisma.Decimal(0),
    max_discount: new Prisma.Decimal(5000),
    usage_limit: null,
    per_customer_limit: 1,
    start_date: null,
    end_date: null,
    is_active: true,
  };

  beforeEach(async () => {
    prisma = {
      voucher: { findMany: jest.fn(), findFirst: jest.fn(), findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
      business: { findUnique: jest.fn().mockResolvedValue({ timezone: "Asia/Jakarta" }) },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn((run: (tx: unknown) => unknown) => run(prisma)),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [VoucherService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(VoucherService);
  });

  describe("create", () => {
    it("menolak jika kode voucher sudah dipakai di business ini", async () => {
      prisma.voucher.findUnique.mockResolvedValue({ id: "v-1" });
      await expect(
        service.create("biz-1", { code: "HEMAT10", discount_type: "percentage", value: 10 }, actor),
      ).rejects.toThrow(ConflictException);
    });

    it("menyimpan kode dalam bentuk uppercase-trim", async () => {
      prisma.voucher.findUnique.mockResolvedValue(null);
      prisma.voucher.create.mockResolvedValue(row);

      await service.create("biz-1", { code: "  hemat10  ", discount_type: "percentage", value: 10 }, actor);

      expect(prisma.voucher.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ business_id: "biz-1", code: "HEMAT10" }),
      });
    });
  });

  describe("update", () => {
    it("menolak jika voucher tidak ditemukan di business", async () => {
      prisma.voucher.findFirst.mockResolvedValue(null);
      await expect(service.update("biz-1", "v-x", { is_active: false }, actor)).rejects.toThrow(NotFoundException);
    });

    it("bisa menonaktifkan voucher (is_active=false) sebagai pengganti delete", async () => {
      prisma.voucher.findFirst.mockResolvedValue(row);
      prisma.voucher.update.mockResolvedValue(row);

      await service.update("biz-1", "v-1", { is_active: false }, actor);

      expect(prisma.voucher.update).toHaveBeenCalledWith({
        where: { id: "v-1" },
        data: expect.objectContaining({ is_active: false }),
      });
      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: "update_voucher", entity_id: "v-1" }),
      });
    });

    it("ganti ke potongan nominal menghapus batas potongan persen", async () => {
      prisma.voucher.findFirst.mockResolvedValue(row);
      prisma.voucher.update.mockResolvedValue(row);

      await service.update("biz-1", "v-1", { discount_type: "fixed_amount", value: 15000 }, actor);

      expect(prisma.voucher.update).toHaveBeenCalledWith({
        where: { id: "v-1" },
        data: expect.objectContaining({ max_discount: null }),
      });
    });
  });
});
