import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { BookingService } from "./booking.service";
import { PrismaService } from "../../prisma/prisma.service";

describe("BookingService", () => {
  let service: BookingService;
  let prisma: any;
  let tx: any;
  const actor = { userId: "user-1", ip: "127.0.0.1" };
  const dto = { outlet_id: "outlet-1", scheduled_at: "2026-11-23T10:00:00.000Z", items: [{ item_id: "service-1", quantity: 1 }] };

  beforeEach(() => {
    tx = {
      booking: { create: jest.fn().mockResolvedValue({ id: "booking-1", booking_number: "BKG-1", outlet_id: "outlet-1", scheduled_at: new Date("2026-11-23T10:00:00.000Z") }), update: jest.fn().mockResolvedValue({ status: "confirmed", scheduled_at: new Date("2026-11-23T10:00:00.000Z") }), findFirstOrThrow: jest.fn().mockResolvedValue({ id: "booking-1" }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn(),
    };
    prisma = {
      businessSetting: { findUnique: jest.fn().mockResolvedValue({ enable_bookings: true }) },
      outlet: { findFirst: jest.fn().mockResolvedValue({ id: "outlet-1" }) },
      customer: { findFirst: jest.fn().mockResolvedValue({ id: "customer-1" }) },
      user: { findFirst: jest.fn().mockResolvedValue({ id: "user-2" }) },
      item: { findMany: jest.fn().mockResolvedValue([{ id: "service-1", item_type: "service", pricing_type: "fixed" }]) },
      itemVariant: { findFirst: jest.fn().mockResolvedValue({ id: "variant-1" }) },
      booking: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue({ id: "booking-1" }) },
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    service = new BookingService(prisma as PrismaService);
  });

  it("membuat booking tenant-scope dan nested service items", async () => {
    await service.create("biz", actor, dto);

    expect(tx.booking.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ business_id: "biz", outlet_id: "outlet-1", items: { create: [{ item_id: "service-1", variant_id: undefined, quantity: expect.anything() }] } }) }));
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "create_booking" }) }));
  });

  it("durasi diambil dari katalog layanan bila tidak dikirim, tanpa dikalikan jumlah", async () => {
    prisma.item.findMany.mockResolvedValue([{ id: "service-1", item_type: "service", duration_minutes: 25 }, { id: "service-2", item_type: "service", duration_minutes: 45 }]);

    await service.create("biz", actor, { ...dto, items: [{ item_id: "service-1", quantity: 3 }, { item_id: "service-2" }] });
    expect(tx.booking.create.mock.calls[0][0].data.duration_minutes).toBe(70);

    await service.create("biz", actor, { ...dto, items: [{ item_id: "service-1" }, { item_id: "service-2" }], duration_minutes: 90 });
    expect(tx.booking.create.mock.calls[1][0].data.duration_minutes).toBe(90);
  });

  it("durasi 60 menit bila layanan tidak punya durasi", async () => {
    await service.create("biz", actor, dto);

    expect(tx.booking.create.mock.calls[0][0].data.duration_minutes).toBe(60);
  });

  it("daftar mengambil jadwal berjalan terpisah dari riwayat lalu mengurutkannya", async () => {
    prisma.booking.findMany
      .mockResolvedValueOnce([{ id: "baru", scheduled_at: new Date("2026-12-01") }])
      .mockResolvedValueOnce([{ id: "lama", scheduled_at: new Date("2026-01-01") }]);

    const result = await service.list("biz", "outlet-1");

    expect(result.map((b) => b.id)).toEqual(["lama", "baru"]);
    for (const [args] of prisma.booking.findMany.mock.calls) {
      expect(args).toMatchObject({ where: { business_id: "biz", outlet_id: "outlet-1" }, orderBy: { scheduled_at: "desc" } });
    }
  });

  it("ringkasan selalu dibatasi bisnis dan outlet", async () => {
    prisma.booking.count = jest.fn().mockResolvedValue(2);

    await expect(service.summary("biz", "outlet-1", "2026-11-30T00:00:00Z", "2026-12-01T00:00:00Z")).resolves.toEqual({ today: 2, pending: 2, late: 2, unpaid: 2 });
    for (const [args] of prisma.booking.count.mock.calls) {
      expect(args.where).toMatchObject({ business_id: "biz", outlet_id: "outlet-1" });
    }
  });

  it("menolak mengubah booking yang sudah batal", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "booking-1", status: "cancelled", scheduled_at: new Date(), transaction_id: null }]);

    await expect(service.update("biz", actor, "booking-1", { notes: "ubah" })).rejects.toThrow(ConflictException);
    expect(tx.booking.update).not.toHaveBeenCalled();
  });

  it("menolak saat fitur booking tidak aktif", async () => {
    prisma.businessSetting.findUnique.mockResolvedValue({ enable_bookings: false });

    await expect(service.create("biz", actor, dto)).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("menolak item produk dan hanya menerima item jasa", async () => {
    prisma.item.findMany.mockResolvedValue([{ id: "service-1", item_type: "product", pricing_type: "fixed" }]);

    await expect(service.create("biz", actor, dto)).rejects.toThrow(BadRequestException);
  });

  it("menolak customer dari tenant lain", async () => {
    prisma.customer.findFirst.mockResolvedValue(null);

    await expect(service.create("biz", actor, { ...dto, customer_id: "foreign-customer" })).rejects.toThrow(NotFoundException);
  });

  it("mengizinkan status pending menjadi confirmed dan menulis audit", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "booking-1", status: "pending", outlet_id: "outlet-1", customer_id: null, assigned_to: null, scheduled_at: new Date("2026-11-23T10:00:00.000Z"), transaction_id: null }]);

    await service.update("biz", actor, "booking-1", { status: "confirmed" });

    expect(tx.booking.update).toHaveBeenCalledWith({ where: { id: "booking-1" }, data: { status: "confirmed", scheduled_at: undefined } });
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "update_booking" }) }));
  });

  it("menolak transisi status yang tidak diizinkan", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "booking-1", status: "pending", outlet_id: "outlet-1", customer_id: null, assigned_to: null, scheduled_at: new Date(), transaction_id: null }]);

    await expect(service.update("biz", actor, "booking-1", { status: "completed" as never })).rejects.toThrow(ConflictException);
    expect(tx.booking.update).not.toHaveBeenCalled();
  });

  it("menolak perubahan booking yang telah ditautkan ke transaksi", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: "booking-1", status: "completed", outlet_id: "outlet-1", customer_id: null, assigned_to: null, scheduled_at: new Date(), transaction_id: "transaction-1" }]);

    await expect(service.update("biz", actor, "booking-1", { notes: "Perubahan" })).rejects.toThrow(ConflictException);
  });
});
