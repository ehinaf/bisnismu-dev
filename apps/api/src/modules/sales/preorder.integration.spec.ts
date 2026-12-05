/**
 * Integration test pesanan (pre-order) — butuh Postgres nyata (`pnpm test:integration`).
 * Alur catering: pesan jauh hari + DP → ubah → tandai tahap → pelunasan memotong
 * stok bahan; batal mengembalikan DP; saldo laci & laporan tetap cocok.
 */
import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { CashdrawerService } from "../cashdrawer/cashdrawer.service";
import { ReportService } from "../report/report.service";
import { PublicReceiptService } from "../public/public-receipt.service";
import { SalesService } from "./sales.service";
import { PreorderService } from "./preorder.service";

describe("PreorderService (integration)", () => {
  let prisma: PrismaService;
  let sales: SalesService;
  let preorders: PreorderService;
  let drawer: CashdrawerService;

  let businessId: string;
  let cashierId: string;
  let cashId: string;
  let transferId: string;
  let customerId: string;

  const inThreeDays = () => new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  // Tanggal kalender usaha (Asia/Jakarta, UTC+7) — tanggal UTC bisa mundur sehari antara 00.00–07.00 WIB.
  const localDate = (offsetDays: number) => new Date(Date.now() + (7 * 60 + offsetDays * 24 * 60) * 60 * 1000).toISOString().slice(0, 10);
  const dec = (value: Prisma.Decimal | string | number) => new Prisma.Decimal(value).toNumber();

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    sales = new SalesService(prisma);
    preorders = new PreorderService(prisma, sales);
    drawer = new CashdrawerService(prisma);

    const business = await prisma.business.create({ data: { name: `Integration Pesanan ${Date.now()}`, timezone: "Asia/Jakarta" } });
    businessId = business.id;
    await prisma.businessSetting.create({ data: { business_id: businessId, enable_preorders: true, enable_kasbon: true } });
    const cashier = await prisma.user.create({
      data: { business_id: businessId, name: "Kasir Pesanan", email: `preorder-${Date.now()}@integration.test`, password_hash: "unused", role: "cashier" },
    });
    cashierId = cashier.id;
    cashId = (await prisma.paymentChannel.create({ data: { business_id: businessId, name: "Tunai", channel_type: "cash" } })).id;
    transferId = (
      await prisma.paymentChannel.create({ data: { business_id: businessId, name: "Transfer BCA", channel_type: "bank_transfer" } })
    ).id;
    customerId = (
      await prisma.customer.create({ data: { business_id: businessId, name: "PT Maju Bersama", phone: "0811", credit_limit: 5_000_000 } })
    ).id;
  });

  afterAll(async () => {
    await prisma.cashDrawerSession.deleteMany({ where: { outlet: { business_id: businessId } } });
    await prisma.business.delete({ where: { id: businessId } });
    await prisma.$disconnect();
  });

  /** Outlet baru + menu nasi box (resep: beras 0,15 kg & ayam 1 potong) + stok bahan. */
  async function kitchen(name: string, stock = { beras: 50, ayam: 200 }) {
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name } });
    const beras = await prisma.item.create({
      data: { business_id: businessId, name: `Beras ${name}`, item_type: "ingredient", base_price: 0, cost_price: 13000 },
    });
    const ayam = await prisma.item.create({
      data: { business_id: businessId, name: `Ayam ${name}`, item_type: "ingredient", base_price: 0, cost_price: 9000 },
    });
    await prisma.inventory.createMany({
      data: [
        { outlet_id: outlet.id, item_id: beras.id, quantity_on_hand: stock.beras },
        { outlet_id: outlet.id, item_id: ayam.id, quantity_on_hand: stock.ayam },
      ],
    });
    const box = await prisma.item.create({
      data: { business_id: businessId, name: `Nasi Box ${name}`, base_price: 25000, cost_price: 14000, use_recipe: true },
    });
    await prisma.recipe.createMany({
      data: [
        { item_id: box.id, ingredient_item_id: beras.id, quantity_used: "0.15" },
        { item_id: box.id, ingredient_item_id: ayam.id, quantity_used: 1 },
      ],
    });
    const stockOf = async (itemId: string) =>
      dec((await prisma.inventory.findFirstOrThrow({ where: { outlet_id: outlet.id, item_id: itemId } })).quantity_on_hand);
    return { outlet, beras, ayam, box, stockOf };
  }

  it("pesan + DP tunai masuk laci, stok belum terpotong, tidak tampil di order ditahan", async () => {
    const k = await kitchen("Dapur A");
    const shift = await drawer.open(businessId, cashierId, { outlet_id: k.outlet.id, opening_balance: 100000 });

    const order = await preorders.create(businessId, cashierId, {
      outlet_id: k.outlet.id,
      customer_id: customerId,
      scheduled_at: inThreeDays(),
      order_type: "delivery",
      delivery_address: "Jl. Merdeka 1",
      delivery_fee: 50000,
      items: [{ item_id: k.box.id, quantity: 100 }],
      deposit: { payment_channel_id: cashId, amount: 1_000_000 },
    });

    expect(order.status).toBe("open");
    expect(order.preorder_stage).toBe("pending");
    expect(dec(order.total)).toBe(2_550_000);
    expect(dec(order.deposit_total)).toBe(1_000_000);
    expect(dec(order.amount_due)).toBe(1_550_000);
    expect(await k.stockOf(k.ayam.id)).toBe(200);

    const held = await sales.listOpenBills(businessId, k.outlet.id);
    expect(held.find((b) => b.id === order.id)).toBeUndefined();

    const current = await drawer.getCurrent(businessId, k.outlet.id);
    expect(dec(current!.summary.cash_in)).toBe(1_000_000);
    expect(dec(current!.summary.expected_balance)).toBe(1_100_000);
    await drawer.close(businessId, cashierId, shift.id, { closing_balance: 1_100_000 });
  });

  it("DP tidak boleh melebihi sisa tagihan; ubah isi tidak boleh di bawah DP", async () => {
    const k = await kitchen("Dapur B");
    const order = await preorders.create(businessId, cashierId, {
      outlet_id: k.outlet.id,
      customer_id: customerId,
      scheduled_at: inThreeDays(),
      order_type: "takeaway",
      items: [{ item_id: k.box.id, quantity: 10 }],
      deposit: { payment_channel_id: transferId, amount: 200000 },
    });
    await expect(preorders.receiveDeposit(businessId, cashierId, order.id, { payment_channel_id: cashId, amount: 60000 })).rejects.toThrow(
      BadRequestException,
    );
    await expect(preorders.update(businessId, order.id, { items: [{ item_id: k.box.id, quantity: 5 }] })).rejects.toThrow(
      BadRequestException,
    );
    const bigger = await preorders.update(businessId, order.id, { items: [{ item_id: k.box.id, quantity: 20 }] });
    expect(dec(bigger.total)).toBe(500000);
    expect(bigger.items).toHaveLength(1);
    // Diantar tanpa alamat ditolak.
    await expect(preorders.update(businessId, order.id, { order_type: "delivery" })).rejects.toThrow(BadRequestException);
  });

  it("pelunasan: DP + sisa tunai, stok bahan terpotong saat selesai, laci & laporan cocok", async () => {
    const k = await kitchen("Dapur C");
    const reports = new ReportService(prisma);
    const order = await preorders.create(businessId, cashierId, {
      outlet_id: k.outlet.id,
      customer_id: customerId,
      scheduled_at: inThreeDays(),
      order_type: "takeaway",
      items: [{ item_id: k.box.id, quantity: 40 }],
      deposit: { payment_channel_id: transferId, amount: 400000 },
    });
    await preorders.setStage(businessId, order.id, "in_progress");

    const needs = await preorders.needs(businessId, {
      outlet_id: k.outlet.id,
      from: localDate(0),
      to: localDate(3),
    });
    const ayamNeed = needs.materials.find((m) => m.item_id === k.ayam.id)!;
    expect(dec(ayamNeed.required)).toBe(40);
    expect(dec(ayamNeed.shortage)).toBe(0);
    expect(needs.menu[0].quantity.toNumber()).toBe(40);

    const shift = await drawer.open(businessId, cashierId, { outlet_id: k.outlet.id, opening_balance: 0 });
    const quote = await sales.quoteBill(businessId, order.id, {});
    expect(dec(quote.amount_due!)).toBe(600000);
    // Sisa harus lunas: bayar kurang ditolak.
    await expect(
      sales.closeBill(businessId, cashierId, order.id, { payments: [{ payment_channel_id: cashId, amount: 500000 }] }),
    ).rejects.toThrow(BadRequestException);

    const done = await sales.closeBill(businessId, cashierId, order.id, { payments: [{ payment_channel_id: cashId, amount: 700000 }] });
    expect(done.status).toBe("completed");
    expect(dec(done.amount_paid)).toBe(1_100_000);
    expect(dec(done.change_due)).toBe(100000);
    expect(await k.stockOf(k.ayam.id)).toBe(160);
    expect(await k.stockOf(k.beras.id)).toBe(44);

    const current = await drawer.getCurrent(businessId, k.outlet.id);
    expect(dec(current!.summary.cash_sales)).toBe(600000);
    expect(current!.summary.by_method.map((m) => m.name)).toEqual(["Tunai"]);
    await drawer.close(businessId, cashierId, shift.id, { closing_balance: 600000 });

    const methods = await reports.paymentMethods(businessId, { outlet_id: k.outlet.id });
    const byName = Object.fromEntries(methods.map((m) => [m.channel_name, dec(m.total_amount)]));
    expect(byName).toEqual({ Tunai: 600000, "Transfer BCA": 400000 });

    const receipt = await new PublicReceiptService(prisma).getReceiptForBusiness(businessId, order.id);
    expect(receipt.payments.map((p) => p.method)).toEqual(["DP · Transfer BCA", "Tunai"]);
  });

  it("pelunasan tanpa pembayaran bila DP sudah menutup total; sisa boleh kasbon", async () => {
    const k = await kitchen("Dapur D");
    const full = await preorders.create(businessId, cashierId, {
      outlet_id: k.outlet.id,
      customer_id: customerId,
      scheduled_at: inThreeDays(),
      order_type: "takeaway",
      items: [{ item_id: k.box.id, quantity: 4 }],
      deposit: { payment_channel_id: transferId, amount: 100000 },
    });
    const paid = await sales.closeBill(businessId, cashierId, full.id, { payments: [] });
    expect(paid.status).toBe("completed");

    const partial = await preorders.create(businessId, cashierId, {
      outlet_id: k.outlet.id,
      customer_id: customerId,
      scheduled_at: inThreeDays(),
      order_type: "takeaway",
      items: [{ item_id: k.box.id, quantity: 10 }],
      deposit: { payment_channel_id: transferId, amount: 100000 },
    });
    await sales.closeBill(businessId, cashierId, partial.id, {
      payments: [{ payment_channel_id: cashId, amount: 150000, is_receivable: true }],
    });
    const receivable = await prisma.customerReceivable.findFirstOrThrow({ where: { transaction_id: partial.id } });
    expect(dec(receivable.amount)).toBe(150000);
  });

  it("batal: DP tunai keluar dari laci yang buka, stok tidak berubah", async () => {
    const k = await kitchen("Dapur E");
    const shift1 = await drawer.open(businessId, cashierId, { outlet_id: k.outlet.id, opening_balance: 0 });
    const order = await preorders.create(businessId, cashierId, {
      outlet_id: k.outlet.id,
      customer_id: customerId,
      scheduled_at: inThreeDays(),
      order_type: "takeaway",
      items: [{ item_id: k.box.id, quantity: 20 }],
      deposit: { payment_channel_id: cashId, amount: 200000 },
    });
    await preorders.receiveDeposit(businessId, cashierId, order.id, { payment_channel_id: transferId, amount: 100000 });
    await drawer.close(businessId, cashierId, shift1.id, { closing_balance: 200000 });

    const shift2 = await drawer.open(businessId, cashierId, { outlet_id: k.outlet.id, opening_balance: 300000 });
    const voided = await sales.voidTransaction(businessId, order.id, "Acara batal", { userId: cashierId, ip: null });
    expect(voided.status).toBe("void");
    expect(await k.stockOf(k.ayam.id)).toBe(200);

    const current = await drawer.getCurrent(businessId, k.outlet.id);
    expect(dec(current!.summary.cash_out)).toBe(200000);
    expect(dec(current!.summary.expected_balance)).toBe(100000);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { business_id: businessId, entity_id: order.id } });
    expect(audit.new_value).toMatchObject({ deposits_returned: "300000", deposits_returned_from_drawer: "200000" });
    await drawer.close(businessId, cashierId, shift2.id, { closing_balance: 100000 });

    const cancelled = await preorders.list(businessId, { outlet_id: k.outlet.id, status: "cancelled" });
    expect(cancelled.map((o) => o.id)).toEqual([order.id]);
  });

  it("fitur nonaktif menolak pesanan baru", async () => {
    const k = await kitchen("Dapur F");
    await prisma.businessSetting.update({ where: { business_id: businessId }, data: { enable_preorders: false } });
    try {
      await expect(
        preorders.create(businessId, cashierId, {
          outlet_id: k.outlet.id,
          customer_id: customerId,
          scheduled_at: inThreeDays(),
          order_type: "takeaway",
          items: [{ item_id: k.box.id, quantity: 1 }],
        }),
      ).rejects.toThrow(BadRequestException);
    } finally {
      await prisma.businessSetting.update({ where: { business_id: businessId }, data: { enable_preorders: true } });
    }
  });
});
