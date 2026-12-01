import { Test } from "@nestjs/testing";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { CustomerService } from "./customer.service";
import { CashdrawerService } from "../cashdrawer/cashdrawer.service";
import { PrismaService } from "../../prisma/prisma.service";

function buildMockTx(overrides: Record<string, unknown> = {}) {
  const base = {
    customerReceivable: {
      findFirst: jest.fn().mockResolvedValue({
        id: "recv-1",
        customer_id: "cust-1",
        business_id: "biz-1",
        amount: new Prisma.Decimal(100000),
        amount_paid: new Prisma.Decimal(0),
        status: "outstanding",
      }),
      update: jest.fn().mockResolvedValue({}),
    },
    receivablePayment: {
      create: jest.fn().mockResolvedValue({ id: "pay-1" }),
    },
    $queryRaw: jest.fn().mockResolvedValue([{ id: "recv-1" }]),
  };
  return { ...base, ...overrides } as any;
}

describe("CustomerService", () => {
  let service: CustomerService;
  let prisma: { customer: { findFirst: jest.Mock; create: jest.Mock }; $transaction: jest.Mock };

  const drawer = { receiveInstallment: jest.fn() };

  beforeEach(async () => {
    drawer.receiveInstallment.mockReset();
    prisma = {
      customer: {
        findFirst: jest.fn().mockResolvedValue({ id: "cust-1", business_id: "biz-1" }),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: "cust-new", ...data })),
      },
      $transaction: jest.fn(),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [CustomerService, { provide: PrismaService, useValue: prisma }, { provide: CashdrawerService, useValue: drawer }],
    }).compile();
    service = moduleRef.get(CustomerService);
  });

  async function runPayment(mockTx: ReturnType<typeof buildMockTx>, amount: number) {
    prisma.$transaction.mockImplementation((fn: any) => fn(mockTx));
    return service.addReceivablePayment("biz-1", "cust-1", "recv-1", "user-1", { amount });
  }

  describe("create", () => {
    it("manajemen boleh mengisi batas kredit", async () => {
      await service.create("biz-1", { name: "Sari", credit_limit: 500000 }, { allowCreditLimit: true });
      expect(prisma.customer.create).toHaveBeenCalledWith({
        data: { name: "Sari", credit_limit: 500000, business_id: "biz-1" },
      });
    });

    it("kasir: batas kredit diabaikan, data lain tetap tersimpan dengan business_id", async () => {
      await service.create("biz-1", { name: "Sari", phone: "0812", credit_limit: 500000 }, { allowCreditLimit: false });
      expect(prisma.customer.create).toHaveBeenCalledWith({
        data: { name: "Sari", phone: "0812", business_id: "biz-1" },
      });
    });
  });

  describe("list", () => {
    // 20 Okt 2026 18:30 UTC = 21 Okt 01:30 WIB.
    beforeEach(() => jest.useFakeTimers({ now: new Date("2026-10-20T18:30:00Z") }));
    afterEach(() => jest.useRealTimers());

    const receivable = (amount: number, paid: number, due: string | null, created: string) => ({
      customer_id: "cust-1",
      amount: new Prisma.Decimal(amount),
      amount_paid: new Prisma.Decimal(paid),
      due_date: due ? new Date(`${due}T00:00:00.000Z`) : null,
      created_at: new Date(created),
    });

    it("menjumlah sisa kasbon, lewat tempo menurut tanggal usaha, dan kunjungan terakhir", async () => {
      const prismaList = prisma as any;
      prismaList.customer.findMany = jest.fn().mockResolvedValue([{ id: "cust-1" }, { id: "cust-2" }]);
      prismaList.business = { findUnique: jest.fn().mockResolvedValue({ timezone: "Asia/Jakarta" }) };
      prismaList.customerReceivable = {
        findMany: jest.fn().mockResolvedValue([
          receivable(100000, 40000, "2026-10-20", "2026-10-06T03:00:00Z"), // kemarin → lewat tempo
          receivable(25000, 0, "2026-10-21", "2026-10-07T03:00:00Z"), // hari ini → belum lewat
          receivable(10000, 0, null, "2026-10-01T03:00:00Z"),
        ]),
      };
      const visit = new Date("2026-10-19T03:00:00Z");
      prismaList.transaction = {
        groupBy: jest.fn().mockResolvedValue([{ customer_id: "cust-1", _max: { completed_at: visit } }]),
      };

      const [first, second] = await service.list("biz-1");

      expect(first.receivable_outstanding.toNumber()).toBe(95000);
      expect(first.receivable_overdue.toNumber()).toBe(60000);
      expect(first.receivable_oldest_at).toEqual(new Date("2026-10-01T03:00:00Z"));
      expect(first.receivable_next_due_date).toEqual(new Date("2026-10-20T00:00:00.000Z"));
      expect(first.last_visit_at).toEqual(visit);
      expect(second.receivable_outstanding.toNumber()).toBe(0);
      expect(second.last_visit_at).toBeNull();
      expect(prismaList.customerReceivable.findMany.mock.calls[0][0].where.business_id).toBe("biz-1");
      expect(prismaList.transaction.groupBy.mock.calls[0][0].where.business_id).toBe("biz-1");
    });
  });

  describe("update & hapus", () => {
    it("null mengosongkan kolom dan tanggal lahir dikirim sebagai Date", async () => {
      const update = jest.fn().mockResolvedValue({});
      (prisma.customer as any).update = update;

      await service.update("biz-1", "cust-1", { email: null, birthday: "1990-05-17" });
      await service.update("biz-1", "cust-1", { birthday: null });

      expect(update.mock.calls[0][0].data).toEqual({ email: null, birthday: new Date("1990-05-17T00:00:00.000Z") });
      expect(update.mock.calls[1][0].data).toEqual({ birthday: null });
    });

    function deleteTx(amount: number | null, amountPaid: number | null) {
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue([{ id: "cust-1" }]),
        customerReceivable: {
          aggregate: jest.fn().mockResolvedValue({ _sum: { amount, amount_paid: amountPaid } }),
        },
        customer: { update: jest.fn().mockResolvedValue({}) },
      };
      prisma.$transaction.mockImplementation((fn: any) => fn(tx));
      return tx;
    }

    it("menolak menghapus pelanggan yang masih punya kasbon", async () => {
      const tx = deleteTx(100000, 40000);
      await expect(service.softDelete("biz-1", "cust-1")).rejects.toThrow(ConflictException);
      expect(tx.customer.update).not.toHaveBeenCalled();
    });

    it("menghapus (soft delete) setelah mengunci baris bila tidak ada sisa kasbon", async () => {
      const tx = deleteTx(null, null);
      await service.softDelete("biz-1", "cust-1");
      expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        tx.customerReceivable.aggregate.mock.invocationCallOrder[0],
      );
      expect(tx.customer.update.mock.calls[0][0].data.deleted_at).toBeInstanceOf(Date);
    });
  });

  it("menolak jika pelanggan tidak ditemukan", async () => {
    prisma.customer.findFirst.mockResolvedValue(null);
    await expect(service.addReceivablePayment("biz-1", "cust-x", "recv-1", "user-1", { amount: 1000 })).rejects.toThrow(
      NotFoundException,
    );
  });

  it("cicilan tunai dengan centang laci diteruskan ke laci di transaksi yang sama; tanpa centang tidak", async () => {
    const mockTx = buildMockTx();
    prisma.$transaction.mockImplementation((fn: any) => fn(mockTx));

    await runPayment(mockTx, 10000);
    expect(drawer.receiveInstallment).not.toHaveBeenCalled();

    await service.addReceivablePayment("biz-1", "cust-1", "recv-1", "user-1", { amount: 10000, paid_to_drawer: true, outlet_id: "outlet-1" });
    expect(drawer.receiveInstallment).toHaveBeenCalledWith(
      mockTx,
      expect.objectContaining({ business_id: "biz-1", userId: "user-1", outlet_id: "outlet-1", amount: new Prisma.Decimal(10000) }),
    );
  });

  it.each([
    ["non-tunai", { payment_method: "qris", outlet_id: "outlet-1" }, "Hanya cicilan tunai"],
    ["tanpa outlet", {}, "Pilih outlet"],
  ])("masuk laci %s ditolak sebelum apa pun tersimpan", async (_label, extra, message) => {
    await expect(
      service.addReceivablePayment("biz-1", "cust-1", "recv-1", "user-1", { amount: 10000, paid_to_drawer: true, ...extra }),
    ).rejects.toThrow(message);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("menolak jika piutang tidak ditemukan", async () => {
    const mockTx = buildMockTx({ customerReceivable: { findFirst: jest.fn().mockResolvedValue(null) } });
    await expect(runPayment(mockTx, 50000)).rejects.toThrow(NotFoundException);
  });

  it("menolak jika piutang sudah lunas", async () => {
    const mockTx = buildMockTx({
      customerReceivable: {
        findFirst: jest.fn().mockResolvedValue({
          id: "recv-1",
          amount: new Prisma.Decimal(100000),
          amount_paid: new Prisma.Decimal(100000),
          status: "paid",
        }),
        update: jest.fn(),
      },
    });
    await expect(runPayment(mockTx, 10000)).rejects.toThrow(BadRequestException);
  });

  it("mengunci baris piutang sebelum membaca sisa (cegah cicilan paralel lebih bayar)", async () => {
    const mockTx = buildMockTx();
    await runPayment(mockTx, 40000);

    const [strings, ...values] = mockTx.$queryRaw.mock.calls[0];
    expect(strings.join("?")).toContain("FROM customer_receivables");
    expect(strings.join("?")).toContain("FOR NO KEY UPDATE");
    expect(values).toEqual(["recv-1", "cust-1", "biz-1"]);
    expect(mockTx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      mockTx.customerReceivable.findFirst.mock.invocationCallOrder[0],
    );
  });

  it("menolak cicilan yang melebihi sisa piutang", async () => {
    const mockTx = buildMockTx();
    await expect(runPayment(mockTx, 150000)).rejects.toThrow(BadRequestException);
  });

  it("status jadi partially_paid saat cicilan belum menutup seluruh piutang", async () => {
    const mockTx = buildMockTx();
    await runPayment(mockTx, 40000);

    expect(mockTx.customerReceivable.update).toHaveBeenCalledWith({
      where: { id: "recv-1" },
      data: { amount_paid: expect.objectContaining({}), status: "partially_paid" },
    });
    const updateArgs = mockTx.customerReceivable.update.mock.calls[0][0].data;
    expect((updateArgs.amount_paid as Prisma.Decimal).toNumber()).toBe(40000);
  });

  it("status jadi paid saat cicilan menutup seluruh sisa piutang", async () => {
    const mockTx = buildMockTx({
      customerReceivable: {
        findFirst: jest.fn().mockResolvedValue({
          id: "recv-1",
          amount: new Prisma.Decimal(100000),
          amount_paid: new Prisma.Decimal(60000),
          status: "partially_paid",
        }),
        update: jest.fn().mockResolvedValue({}),
      },
    });
    await runPayment(mockTx, 40000);

    const updateArgs = mockTx.customerReceivable.update.mock.calls[0][0].data;
    expect(updateArgs.status).toBe("paid");
    expect((updateArgs.amount_paid as Prisma.Decimal).toNumber()).toBe(100000);
  });
});
