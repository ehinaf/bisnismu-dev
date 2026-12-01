import { Test } from "@nestjs/testing";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditLogService } from "./audit-log.service";
import { AuditLogQueryDto } from "./dto/audit-log-query.dto";

describe("AuditLogQueryDto.actions", () => {
  const parse = (actions: string) => plainToInstance(AuditLogQueryDto, { actions });

  it("memecah daftar aksi berpisah koma", () => {
    const dto = parse("void_transaction, refund_transaction");
    expect(dto.actions).toEqual(["void_transaction", "refund_transaction"]);
    expect(validateSync(dto)).toHaveLength(0);
  });

  it("menolak aksi yang tidak dikenal", () => {
    expect(validateSync(parse("void_transaction,hapus_semua"))).not.toHaveLength(0);
  });
});

describe("AuditLogService.list", () => {
  let service: AuditLogService;
  let prisma: any;

  beforeEach(async () => {
    const empty = jest.fn().mockResolvedValue([]);
    prisma = {
      business: { findUnique: jest.fn().mockResolvedValue({ timezone: "Asia/Jakarta" }) },
      auditLog: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "log-1",
            action: "void_transaction",
            entity_type: "transaction",
            entity_id: "trx-1",
            old_value: { total: "16000" },
            new_value: { reason: "Salah jumlah", status: "void" },
            ip_address: null,
            created_at: new Date("2026-11-29T04:20:00Z"),
            user: { id: "user-1", name: "Dimas", role: "cashier" },
          },
        ]),
        count: jest.fn().mockResolvedValue(1),
        groupBy: jest.fn().mockResolvedValue([{ user_id: "user-1" }, { user_id: null }]),
      },
      user: { findMany: jest.fn().mockResolvedValue([{ id: "user-1", name: "Dimas" }]) },
      transaction: {
        findMany: jest.fn().mockResolvedValue([
          { id: "trx-1", transaction_number: "INV-1", total: { toFixed: () => "16000.00" } },
        ]),
      },
      item: { findMany: empty },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [AuditLogService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(AuditLogService);
  });

  it("menyaring per usaha, rentang tanggal zona usaha, aksi, dan pelaku", async () => {
    await service.list("biz-1", {
      from: "2026-11-29",
      to: "2026-11-29",
      actions: ["void_transaction"],
      user_id: "user-1",
    });
    const where = prisma.auditLog.findMany.mock.calls[0][0].where;
    expect(where.business_id).toBe("biz-1");
    expect(where.action).toEqual({ in: ["void_transaction"] });
    expect(where.user_id).toBe("user-1");
    // 29 Nov 00:00 WIB = 28 Nov 17:00 UTC; batas atas = awal hari berikutnya.
    expect(where.created_at.gte.toISOString()).toBe("2026-11-28T17:00:00.000Z");
    expect(where.created_at.lt.toISOString()).toBe("2026-11-29T17:00:00.000Z");
    // Daftar pelaku untuk filter tidak ikut disaring oleh pelaku terpilih.
    expect(prisma.auditLog.groupBy.mock.calls[0][0].where.user_id).toBeUndefined();
    // Pencarian nama pelaku tetap dibatasi ke usaha ini.
    expect(prisma.user.findMany.mock.calls[0][0].where).toEqual({ id: { in: ["user-1"] }, business_id: "biz-1" });
  });

  it("melengkapi baris dengan subjek yang bisa ditautkan", async () => {
    const result = await service.list("biz-1", {});
    expect(result.rows[0].subject).toEqual({ label: "INV-1", href: "/receipt/trx-1", amount: "16000.00" });
    expect(prisma.transaction.findMany.mock.calls[0][0].where).toEqual({ id: { in: ["trx-1"] }, business_id: "biz-1" });
    expect(result.actors).toEqual([{ id: "user-1", name: "Dimas" }]);
    expect(result).toMatchObject({ total: 1, page: 1, page_size: 50 });
  });
});
