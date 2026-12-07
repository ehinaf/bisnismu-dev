/**
 * Integration test faktur — butuh Postgres nyata (`pnpm test:integration`).
 * Kasus servis komputer: 3 unit untuk satu instansi dicatat sebagai 3 transaksi
 * kasbon, lalu digabung jadi satu faktur dengan subtotal per bagian; satu
 * transfer dari instansi melunasi kasbon tiap transaksi sesuai urutan bagian.
 */
import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { CashdrawerService } from "../cashdrawer/cashdrawer.service";
import { CustomerService } from "../customer/customer.service";
import { SalesService } from "../sales/sales.service";
import { InvoiceService } from "./invoice.service";

describe("InvoiceService (integration)", () => {
  let prisma: PrismaService;
  let sales: SalesService;
  let invoices: InvoiceService;

  let businessId: string;
  let outletId: string;
  let cashierId: string;
  let cashId: string;
  let courtId: string;
  let otherCustomerId: string;
  let ssdId: string;
  let ramId: string;
  let pasteId: string;
  let serviceId: string;

  const dec = (value: Prisma.Decimal | string | number) => new Prisma.Decimal(value).toNumber();
  const actor = () => ({ userId: cashierId, ip: "127.0.0.1" });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    sales = new SalesService(prisma);
    invoices = new InvoiceService(prisma, new CustomerService(prisma, new CashdrawerService(prisma)));

    const business = await prisma.business.create({ data: { name: `Integration Faktur ${Date.now()}`, timezone: "Asia/Jakarta" } });
    businessId = business.id;
    await prisma.businessSetting.create({ data: { business_id: businessId, enable_kasbon: true } });
    outletId = (await prisma.outlet.create({ data: { business_id: businessId, name: "Servis Komputer" } })).id;
    cashierId = (
      await prisma.user.create({
        data: { business_id: businessId, name: "Kasir Faktur", email: `invoice-${Date.now()}@integration.test`, password_hash: "unused", role: "owner" },
      })
    ).id;
    cashId = (await prisma.paymentChannel.create({ data: { business_id: businessId, name: "Tunai", channel_type: "cash" } })).id;
    courtId = (
      await prisma.customer.create({
        data: { business_id: businessId, name: "Pengadilan Negeri", address: "Jl. Pramuka 9", credit_limit: 10_000_000 },
      })
    ).id;
    otherCustomerId = (await prisma.customer.create({ data: { business_id: businessId, name: "SD Negeri 1", credit_limit: 10_000_000 } })).id;

    const service = (name: string, price: number) =>
      prisma.item.create({ data: { business_id: businessId, name, item_type: "service", track_stock: false, base_price: price, cost_price: 0 } });
    ssdId = (await service("SSD SATA 256GB", 320000)).id;
    ramId = (await service("RAM DDR3 8GB", 160000)).id;
    pasteId = (await service("Thermal Paste", 50000)).id;
    serviceId = (await service("Jasa Pemasangan", 120000)).id;
  });

  afterAll(async () => {
    await prisma.invoice.deleteMany({ where: { business_id: businessId } });
    await prisma.cashDrawerSession.deleteMany({ where: { outlet: { business_id: businessId } } });
    await prisma.business.delete({ where: { id: businessId } });
    await prisma.$disconnect();
  });

  /** Satu unit servis dicatat sebagai kasbon penuh atas nama pelanggan. */
  async function kasbonSale(customerId: string | null, itemIds: string[], total: number, notes?: string) {
    return sales.createTransaction(businessId, cashierId, {
      outlet_id: outletId,
      ...(customerId ? { customer_id: customerId } : {}),
      notes,
      items: itemIds.map((item_id) => ({ item_id, quantity: 1 })),
      payments: [{ payment_channel_id: cashId, amount: total, is_receivable: !!customerId }],
    });
  }

  it("menggabungkan 3 transaksi jadi satu faktur bersubtotal, lalu satu pembayaran dibagi per kasbon", async () => {
    const asus = await kasbonSale(courtId, [ssdId, serviceId], 440000, "PC ASUS AIO");
    const room1 = await kasbonSale(courtId, [ssdId, ramId, serviceId], 600000);
    const room2 = await kasbonSale(courtId, [ssdId, ramId, pasteId, serviceId], 650000);
    const other = await kasbonSale(otherCustomerId, [serviceId], 120000);

    const eligible = await invoices.eligibleTransactions(businessId, { customer_id: courtId });
    expect(eligible.map((t) => t.id).sort()).toEqual([asus.id, room1.id, room2.id].sort());
    expect(eligible.find((t) => t.id === asus.id)?.amount_due).toBe("440000.00");

    const invoice = await invoices.create(businessId, cashierId, {
      bill_to_name: "Pengadilan Negeri Banyumas",
      bill_to_address: "Jalan Pramuka No 9 Banyumas",
      due_date: "2099-12-31",
      transactions: [
        { transaction_id: asus.id, label: "Perbaikan PC ASUS V241FAT" },
        { transaction_id: room1.id, label: "Perbaikan PC Rakitan (Ruang Sidang 1)" },
        { transaction_id: room2.id, label: "Perbaikan PC Rakitan (Ruang Sidang 2)" },
      ],
    });
    expect(invoice.invoice_number).toMatch(/^FKT\/\d{4}\/\d{2}\/0001$/);
    expect(invoice.customer_id).toBe(courtId); // diambil dari transaksinya
    expect(invoice.sections.map((s) => [s.label, dec(s.transaction.total)])).toEqual([
      ["Perbaikan PC ASUS V241FAT", 440000],
      ["Perbaikan PC Rakitan (Ruang Sidang 1)", 600000],
      ["Perbaikan PC Rakitan (Ruang Sidang 2)", 650000],
    ]);
    expect(invoice.sections[2].transaction.items.map((i) => i.item_name_snapshot)).toContain("Thermal Paste");
    expect(invoice.totals.total).toBe("1690000.00");
    expect(invoice.totals.amount_due).toBe("1690000.00");
    expect(invoice.status).toBe("unpaid");

    // Satu transaksi hanya boleh di satu faktur berlaku.
    await expect(
      invoices.create(businessId, cashierId, { bill_to_name: "X", transactions: [{ transaction_id: room1.id }] }),
    ).rejects.toThrow(/sudah ada di faktur FKT/);
    // Pelanggan berbeda tidak bisa digabung.
    await expect(
      invoices.create(businessId, cashierId, { bill_to_name: "X", transactions: [{ transaction_id: other.id }, { transaction_id: asus.id }] }),
    ).rejects.toThrow(BadRequestException);
    // Transaksi yang sudah difakturkan tidak bisa di-void / refund diam-diam.
    await expect(sales.voidTransaction(businessId, room2.id, "salah input", actor())).rejects.toThrow(/tercantum di faktur/);
    const refundLine = room2.items[0];
    await expect(
      sales.refundTransaction(businessId, room2.id, { lines: [{ transaction_item_id: refundLine.id, quantity: 1 }], payment_channel_id: cashId, reason: "retur" } as never, actor()),
    ).rejects.toThrow(/tercantum di faktur/);

    // Transfer Rp 700.000: bagian 1 lunas (440rb), bagian 2 terbayar 260rb.
    await expect(invoices.receivePayment(businessId, invoice.id, cashierId, { amount: 2_000_000, payment_method: "transfer" })).rejects.toThrow(
      /melebihi sisa tagihan/,
    );
    const paid = await invoices.receivePayment(businessId, invoice.id, cashierId, { amount: 700000, payment_method: "transfer" });
    expect(paid.status).toBe("partial");
    expect(paid.totals.amount_due).toBe("990000.00");
    expect(paid.sections.map((s) => s.amount_due)).toEqual(["0.00", "340000.00", "650000.00"]);
    const receivable = await prisma.customerReceivable.findFirstOrThrow({ where: { transaction_id: asus.id }, include: { payments: true } });
    expect(receivable.status).toBe("paid");
    expect(receivable.payments[0].notes).toBe(`Faktur ${invoice.invoice_number}`);

    // Ubah: urutan dibalik, bagian ketiga dikeluarkan.
    const edited = await invoices.update(businessId, invoice.id, {
      transactions: [
        { transaction_id: room1.id, label: "Ruang Sidang 1" },
        { transaction_id: asus.id, label: null },
      ],
    });
    expect(edited.sections.map((s) => s.transaction.id)).toEqual([room1.id, asus.id]);
    expect(edited.sections[1].label).toBeNull();
    expect(edited.totals.total).toBe("1040000.00");
    expect((await invoices.eligibleTransactions(businessId, { customer_id: courtId })).map((t) => t.id)).toEqual([room2.id]);

    const list = await invoices.list(businessId, { status: "unpaid" });
    expect(list.rows.map((r) => r.id)).toContain(invoice.id);
    expect(list.rows.find((r) => r.id === invoice.id)).toMatchObject({ total: "1040000.00", amount_due: "340000.00", status: "partial" });
    expect(list.counts.unpaid).toBeGreaterThanOrEqual(1);

    // Batal: tercatat di audit, transaksinya bebas lagi, nomor berikutnya lanjut.
    const cancelled = await invoices.cancel(businessId, invoice.id, actor(), { reason: "salah alamat" });
    expect(cancelled.status).toBe("cancelled");
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { business_id: businessId, action: "cancel_invoice", entity_id: invoice.id } });
    expect(audit.new_value).toEqual({ reason: "salah alamat" });
    await expect(invoices.cancel(businessId, invoice.id, actor(), { reason: "lagi" })).rejects.toThrow(/sudah dibatalkan/);
    await expect(invoices.receivePayment(businessId, invoice.id, cashierId, { amount: 1000 })).rejects.toThrow(/dibatalkan/);

    const again = await invoices.create(businessId, cashierId, {
      bill_to_name: "Pengadilan Negeri Banyumas",
      transactions: [{ transaction_id: room1.id }, { transaction_id: room2.id }],
    });
    expect(again.invoice_number).toMatch(/\/0002$/);
    // Penjaga faktur sudah lepas; yang menolak sekarang aturan kasbon (bagian 1 sudah dibayar).
    await expect(sales.voidTransaction(businessId, asus.id, "boleh lagi", actor())).rejects.toThrow(/sudah dicicil/);
  });

  it("transaksi tunai tanpa pelanggan langsung lunas; open bill / void tidak bisa difakturkan", async () => {
    const cash = await kasbonSale(null, [serviceId], 120000);
    const invoice = await invoices.create(businessId, cashierId, {
      bill_to_name: "SMK Negeri 2",
      customer_id: otherCustomerId, // boleh diisi manual karena transaksinya tanpa pelanggan
      transactions: [{ transaction_id: cash.id }],
    });
    expect(invoice.status).toBe("paid");
    expect(invoice.customer_id).toBe(otherCustomerId);
    await expect(invoices.receivePayment(businessId, invoice.id, cashierId, { amount: 1000 })).rejects.toThrow(/sudah lunas/);

    const voided = await kasbonSale(null, [serviceId], 120000);
    await sales.voidTransaction(businessId, voided.id, "batal", actor());
    await expect(
      invoices.create(businessId, cashierId, { bill_to_name: "X", transactions: [{ transaction_id: voided.id }] }),
    ).rejects.toThrow(/hanya penjualan yang sudah selesai/);
    await expect(
      invoices.create(businessId, cashierId, { bill_to_name: "X", due_date: "2000-01-01", transactions: [{ transaction_id: cash.id }] }),
    ).rejects.toThrow(/Jatuh tempo/);
  });
});
