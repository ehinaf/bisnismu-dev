/**
 * Integration test SalesService — butuh Postgres nyata (lihat .env DATABASE_URL).
 * Dijalankan terpisah dari unit test biasa: `pnpm test:integration`.
 * Di CI dijalankan job `integration` (.github/workflows/ci.yml) dengan service Postgres.
 */
import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { toHttpException } from "../../common/filters/prisma-exception.filter";
import { zonedParts, addDays, dateOnly } from "../../common/utils/business-time";
import { CashdrawerService } from "../cashdrawer/cashdrawer.service";
import { CustomerService } from "../customer/customer.service";
import { ReportService } from "../report/report.service";
import { CommissionService } from "../commission/commission.service";
import { ExpenseService } from "../expense/expense.service";
import { BookingService } from "../booking/booking.service";
import { StockOpnameService } from "../inventory/stock-opname.service";
import { StockTransferService } from "../inventory/stock-transfer.service";
import { ProcurementService } from "../procurement/procurement.service";
import { AttentionService } from "../dashboard/attention.service";
import { DashboardService } from "../dashboard/dashboard.service";
import { InventoryService } from "../inventory/inventory.service";
import { PurchaseAttachmentService } from "../procurement/purchase-attachment.service";
import { OutletService } from "../tenant/outlet.service";
import { PublicReceiptService } from "../public/public-receipt.service";
import { SalesService } from "./sales.service";
import { CreateTransactionDto } from "./dto/create-transaction.dto";

describe("SalesService (integration)", () => {
  let prisma: PrismaService;
  let service: SalesService;
  let drawer: CashdrawerService;
  let customers: CustomerService;

  let businessId: string;
  let outletId: string;
  let cashierId: string;
  let paymentChannelId: string;
  let qrisChannelId: string;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    service = new SalesService(prisma);
    drawer = new CashdrawerService(prisma);
    customers = new CustomerService(prisma, drawer);

    const business = await prisma.business.create({
      data: { name: `Integration Test Business ${Date.now()}` },
    });
    businessId = business.id;

    const outlet = await prisma.outlet.create({
      data: { business_id: businessId, name: "Outlet Uji" },
    });
    outletId = outlet.id;

    const cashier = await prisma.user.create({
      data: {
        business_id: businessId,
        name: "Kasir Uji",
        email: `cashier-${Date.now()}@integration.test`,
        password_hash: "unused",
        role: "cashier",
      },
    });
    cashierId = cashier.id;

    const channel = await prisma.paymentChannel.create({
      data: { business_id: businessId, name: "Tunai", channel_type: "cash" },
    });
    paymentChannelId = channel.id;

    const qris = await prisma.paymentChannel.create({
      data: { business_id: businessId, name: "QRIS", channel_type: "qris" },
    });
    qrisChannelId = qris.id;
  });

  afterAll(async () => {
    // Business cascade-deletes hampir semua row anak (outlet, item, inventory,
    // transactions, payments, stock_movements, document_counters, dst).
    // Sesi laci dihapus dulu: FK opened_by → users (RESTRICT) bisa mendahului
    // cascade outlet → cash_drawer_sessions.
    await prisma.cashDrawerSession.deleteMany({ where: { outlet: { business_id: businessId } } });
    // Sama untuk booking_items → items dan commission_entries → users.
    await prisma.booking.deleteMany({ where: { business_id: businessId } });
    await prisma.commissionEntry.deleteMany({ where: { business_id: businessId } });
    // Dokumen stok merujuk item & outlet tanpa cascade.
    await prisma.stockTransfer.deleteMany({ where: { business_id: businessId } });
    await prisma.stockOpname.deleteMany({ where: { outlet: { business_id: businessId } } });
    await prisma.purchaseOrder.deleteMany({ where: { business_id: businessId } });
    await prisma.business.delete({ where: { id: businessId } });
    await prisma.$disconnect();
  });

  async function createItemWithStock(name: string, stock: number, price = 10000, atOutletId = outletId) {
    const item = await prisma.item.create({
      data: { business_id: businessId, name, base_price: price, cost_price: 6000 },
    });
    await prisma.inventory.create({
      data: { outlet_id: atOutletId, item_id: item.id, quantity_on_hand: stock },
    });
    return item;
  }

  function buildDto(itemId: string, quantity: number, amount: number): CreateTransactionDto {
    return {
      outlet_id: outletId,
      items: [{ item_id: itemId, quantity }],
      payments: [{ payment_channel_id: paymentChannelId, amount }],
    };
  }

  async function stockOf(itemId: string, atOutletId = outletId) {
    const inventory = await prisma.inventory.findFirstOrThrow({ where: { outlet_id: atOutletId, item_id: itemId } });
    return inventory.quantity_on_hand.toNumber();
  }

  /**
   * Buka koneksi pool lebih dulu. Tanpa ini, hanya request pertama yang dapat
   * koneksi siaga — sisanya menunggu koneksi baru (~40 ms) dan baru mulai
   * setelah request pertama commit, sehingga race condition tidak pernah teruji.
   */
  async function warmUpPool(connections = 10) {
    await Promise.all(
      Array.from({ length: connections }, () =>
        prisma.$transaction(async (tx) => tx.$queryRaw`SELECT pg_sleep(0.05)::text AS warm`),
      ),
    );
  }

  function rejectionMessages(results: PromiseSettledResult<unknown>[]) {
    return results
      .filter((r): r is PromiseRejectedResult => r.status === "rejected")
      .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));
  }

  it("happy path: membuat transaksi lengkap dan mengurangi stok", async () => {
    const item = await createItemWithStock("Item Happy Path", 10);

    const result = await service.createTransaction(businessId, cashierId, buildDto(item.id, 2, 20000));

    expect(result.subtotal.toNumber()).toBe(20000);
    expect(result.total.toNumber()).toBe(20000);
    expect(result.items).toHaveLength(1);
    expect(result.payments).toHaveLength(1);

    const inventory = await prisma.inventory.findFirst({ where: { outlet_id: outletId, item_id: item.id } });
    expect(inventory!.quantity_on_hand.toNumber()).toBe(8);

    const movements = await prisma.stockMovement.findMany({ where: { inventory_id: inventory!.id } });
    expect(movements).toHaveLength(1);
    expect(movements[0].quantity.toNumber()).toBe(-2);
  });

  it("konkurensi: 20 request paralel beli stok terakhir (5 unit) → tepat 5 sukses", async () => {
    const item = await createItemWithStock("Item Stok Terbatas", 5);

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => service.createTransaction(businessId, cashierId, buildDto(item.id, 1, 10000))),
    );

    const succeeded = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");

    expect(succeeded).toHaveLength(5);
    expect(failed).toHaveLength(15);

    const inventory = await prisma.inventory.findFirst({ where: { outlet_id: outletId, item_id: item.id } });
    expect(inventory!.quantity_on_hand.toNumber()).toBe(0);

    const movements = await prisma.stockMovement.findMany({ where: { inventory_id: inventory!.id } });
    expect(movements).toHaveLength(5);
  });

  it("nomor struk: 20 request paralel → 20 nomor unik", async () => {
    const item = await createItemWithStock("Item Stok Banyak", 1000);

    const results = await Promise.all(
      Array.from({ length: 20 }, () => service.createTransaction(businessId, cashierId, buildDto(item.id, 1, 10000))),
    );

    const numbers = results.map((r) => r.transaction_number);
    const uniqueNumbers = new Set(numbers);
    expect(uniqueNumbers.size).toBe(20);
  });

  it("nomor struk memuat tanggal lokal usaha (Asia/Jakarta), bukan tanggal UTC server", async () => {
    const item = await createItemWithStock("Item Tanggal Struk", 10);

    const result = await service.createTransaction(businessId, cashierId, buildDto(item.id, 1, 10000));

    const localDate = zonedParts(new Date(), "Asia/Jakarta").date.replace(/-/g, "");
    expect(result.transaction_number).toContain(`-${localDate}-`);
  });

  it("rollback: kegagalan di item ke-2 tidak mengubah stok item ke-1", async () => {
    const itemOk = await createItemWithStock("Item Cukup Stok", 10);
    const itemHabis = await createItemWithStock("Item Habis Stok", 0);

    const dto: CreateTransactionDto = {
      outlet_id: outletId,
      items: [
        { item_id: itemOk.id, quantity: 1 },
        { item_id: itemHabis.id, quantity: 1 },
      ],
      payments: [{ payment_channel_id: paymentChannelId, amount: 20000 }],
    };

    await expect(service.createTransaction(businessId, cashierId, dto)).rejects.toThrow();

    const inventoryOk = await prisma.inventory.findFirst({ where: { outlet_id: outletId, item_id: itemOk.id } });
    expect(inventoryOk!.quantity_on_hand.toNumber()).toBe(10);

    const movements = await prisma.stockMovement.findMany({ where: { inventory_id: inventoryOk!.id } });
    expect(movements).toHaveLength(0);
  });

  it("item track_stock=false (jasa) tidak butuh baris inventory", async () => {
    const service_item = await prisma.item.create({
      data: {
        business_id: businessId,
        name: "Jasa Cuci",
        item_type: "service",
        track_stock: false,
        base_price: 15000,
      },
    });

    const result = await service.createTransaction(businessId, cashierId, buildDto(service_item.id, 1, 15000));
    expect(result.total.toNumber()).toBe(15000);
  });

  it("kasbon: pembayaran is_receivable membuat customer_receivables dan menghormati credit_limit", async () => {
    await prisma.businessSetting.upsert({
      where: { business_id: businessId },
      create: { business_id: businessId, enable_kasbon: true },
      update: { enable_kasbon: true },
    });
    const customer = await prisma.customer.create({
      data: { business_id: businessId, name: "Pelanggan Kasbon", credit_limit: 50000 },
    });
    const item = await createItemWithStock("Item Kasbon", 10);

    const dto: CreateTransactionDto = {
      outlet_id: outletId,
      customer_id: customer.id,
      items: [{ item_id: item.id, quantity: 1 }],
      payments: [{ payment_channel_id: paymentChannelId, amount: 10000, is_receivable: true }],
    };

    const result = await service.createTransaction(businessId, cashierId, dto);
    expect(result.total.toNumber()).toBe(10000);

    const receivable = await prisma.customerReceivable.findFirst({ where: { customer_id: customer.id } });
    expect(receivable).not.toBeNull();
    expect(receivable!.amount.toNumber()).toBe(10000);

    const updatedCustomer = await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } });
    expect(updatedCustomer.total_spent.toNumber()).toBe(10000);
    expect(updatedCustomer.visit_count).toBe(1);
  });

  it("pelanggan: daftar memuat sisa kasbon & riwayat; tidak bisa dihapus selagi berutang", async () => {
    const customer = await prisma.customer.create({
      data: { business_id: businessId, name: "Pelanggan Berutang", credit_limit: 50000 },
    });
    const item = await createItemWithStock("Item Utang", 10);
    await service.createTransaction(businessId, cashierId, {
      outlet_id: outletId,
      customer_id: customer.id,
      items: [{ item_id: item.id, quantity: 2 }],
      payments: [{ payment_channel_id: paymentChannelId, amount: 20000, is_receivable: true }],
    });

    // Pengaturan baru memakai jatuh tempo bawaan 14 hari.
    const today = zonedParts(new Date(), "Asia/Jakarta").date;
    const created = await prisma.customerReceivable.findFirstOrThrow({ where: { customer_id: customer.id } });
    expect(created.due_date).toEqual(dateOnly(addDays(today, 14)));

    const row = (await customers.list(businessId)).find((c) => c.id === customer.id)!;
    expect(row.receivable_outstanding.toNumber()).toBe(20000);
    expect(row.receivable_overdue.toNumber()).toBe(0);
    expect(row.last_visit_at).toBeInstanceOf(Date);

    const history = await customers.purchaseHistory(businessId, customer.id);
    expect(history).toHaveLength(1);
    expect(history[0].items[0].item_name_snapshot).toBe("Item Utang");

    await expect(customers.softDelete(businessId, customer.id)).rejects.toThrow("masih punya kasbon");

    const receivable = await prisma.customerReceivable.findFirstOrThrow({ where: { customer_id: customer.id } });
    await customers.addReceivablePayment(businessId, customer.id, receivable.id, cashierId, { amount: 20000 });
    await customers.update(businessId, customer.id, { birthday: "1990-05-17", notes: "langganan" });
    await customers.update(businessId, customer.id, { notes: null });
    const updated = await customers.getOne(businessId, customer.id);
    expect(updated.birthday?.toISOString().slice(0, 10)).toBe("1990-05-17");
    expect(updated.notes).toBeNull();
    await customers.softDelete(businessId, customer.id);
    expect((await customers.list(businessId)).some((c) => c.id === customer.id)).toBe(false);
  });

  // ===================================================================
  // Konkurensi & integritas uang (Sprint 1 hardening)
  // ===================================================================

  it("deadlock: checkout & tambah pesanan open bill dengan urutan item berlawanan, paralel berulang → tidak ada yang gagal", async () => {
    const itemA = await createItemWithStock("Item Kunci A", 1000);
    const itemB = await createItemWithStock("Item Kunci B", 1000);
    const bills = [];
    for (let i = 0; i < 4; i++) bills.push(await service.openBill(businessId, cashierId, { outlet_id: outletId }));

    const AB = [
      { item_id: itemA.id, quantity: 1 },
      { item_id: itemB.id, quantity: 1 },
    ];
    const BA = [...AB].reverse();
    const ROUNDS = 15;

    const results: PromiseSettledResult<unknown>[] = [];
    for (let round = 0; round < ROUNDS; round++) {
      results.push(
        ...(await Promise.allSettled([
          service.createTransaction(businessId, cashierId, {
            outlet_id: outletId,
            items: AB,
            payments: [{ payment_channel_id: paymentChannelId, amount: 20000 }],
          }),
          service.addBillItems(businessId, cashierId, bills[0].id, { items: BA }),
          service.addBillItems(businessId, cashierId, bills[1].id, { items: AB }),
          service.addBillItems(businessId, cashierId, bills[2].id, { items: BA }),
          service.addBillItems(businessId, cashierId, bills[3].id, { items: AB }),
        ])),
      );
    }

    expect(rejectionMessages(results)).toEqual([]);
    expect(await stockOf(itemA.id)).toBe(1000 - ROUNDS * 5);
    expect(await stockOf(itemB.id)).toBe(1000 - ROUNDS * 5);
  });

  it("voucher usage_limit=3: 10 checkout paralel → tepat 3 yang berhasil memakai voucher", async () => {
    const item = await createItemWithStock("Item Voucher Paralel", 100);
    const voucher = await prisma.voucher.create({
      data: { business_id: businessId, code: "PARALEL3", discount_type: "fixed_amount", value: 1000, usage_limit: 3, per_customer_limit: 0 },
    });

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        service.createTransaction(businessId, cashierId, { ...buildDto(item.id, 1, 10000), voucher_code: "paralel3" }),
      ),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    for (const message of rejectionMessages(results)) expect(message).toContain("batas pemakaian");
    const updated = await prisma.voucher.findUniqueOrThrow({ where: { id: voucher.id } });
    expect(updated.usage_count).toBe(3);
    expect(await prisma.voucherRedemption.count({ where: { voucher_id: voucher.id } })).toBe(3);
  });

  it("kasbon paralel dari 4 outlet: credit_limit 50.000, masing-masing 20.000 → tepat 2 berhasil", async () => {
    await prisma.businessSetting.upsert({
      where: { business_id: businessId },
      create: { business_id: businessId, enable_kasbon: true },
      update: { enable_kasbon: true },
    });
    const customer = await prisma.customer.create({
      data: { business_id: businessId, name: "Pelanggan Kasbon Paralel", credit_limit: 50000 },
    });
    const item = await prisma.item.create({
      data: { business_id: businessId, name: "Item Kasbon Paralel", base_price: 20000, cost_price: 10000 },
    });
    const outlets = [];
    for (let i = 0; i < 4; i++) {
      const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: `Outlet Kasbon ${i}` } });
      await prisma.inventory.create({ data: { outlet_id: outlet.id, item_id: item.id, quantity_on_hand: 10 } });
      outlets.push(outlet);
    }

    const results = await Promise.allSettled(
      outlets.map((outlet) =>
        service.createTransaction(businessId, cashierId, {
          outlet_id: outlet.id,
          customer_id: customer.id,
          items: [{ item_id: item.id, quantity: 1 }],
          payments: [{ payment_channel_id: paymentChannelId, amount: 20000, is_receivable: true }],
        }),
      ),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    for (const message of rejectionMessages(results)) expect(message).toContain("batas kredit");
    const outstanding = await prisma.customerReceivable.aggregate({
      where: { customer_id: customer.id },
      _sum: { amount: true },
    });
    expect(outstanding._sum.amount!.toNumber()).toBe(40000);
  });

  it("cicilan kasbon paralel tidak bisa melebihi sisa piutang", async () => {
    const customer = await prisma.customer.create({
      data: { business_id: businessId, name: "Pelanggan Cicilan", credit_limit: 1000000 },
    });
    const receivable = await prisma.customerReceivable.create({
      data: { business_id: businessId, customer_id: customer.id, amount: 100000 },
    });
    await warmUpPool();

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () =>
        customers.addReceivablePayment(businessId, customer.id, receivable.id, cashierId, { amount: 60000 }),
      ),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const updated = await prisma.customerReceivable.findUniqueOrThrow({ where: { id: receivable.id } });
    expect(updated.amount_paid.toNumber()).toBe(60000);
    expect(updated.status).toBe("partially_paid");
    // Invarian: total cicilan yang tercatat = amount_paid (tanpa kunci → lost update).
    const recorded = await prisma.receivablePayment.aggregate({
      where: { receivable_id: receivable.id },
      _sum: { amount: true },
    });
    expect(recorded._sum.amount!.toNumber()).toBe(60000);
  });

  it("cicilan tunai masuk laci terbuka dan ikut saldo seharusnya; tanpa laci seluruhnya batal", async () => {
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Cicilan" } });
    const item = await createItemWithStock("Item Cicilan Laci", 10, 50000, outlet.id);
    const customer = await prisma.customer.create({ data: { business_id: businessId, name: "Bu Cicil", credit_limit: 500000 } });
    await prisma.businessSetting.upsert({
      where: { business_id: businessId },
      create: { business_id: businessId, enable_kasbon: true },
      update: { enable_kasbon: true },
    });
    await service.createTransaction(businessId, cashierId, {
      ...buildDto(item.id, 1, 50000),
      outlet_id: outlet.id,
      customer_id: customer.id,
      payments: [{ payment_channel_id: paymentChannelId, amount: 50000, is_receivable: true }],
    });
    const receivable = await prisma.customerReceivable.findFirstOrThrow({ where: { customer_id: customer.id } });
    const pay = (extra: object) =>
      customers.addReceivablePayment(businessId, customer.id, receivable.id, cashierId, { amount: 20000, ...extra });
    const paid = async () => (await prisma.customerReceivable.findUniqueOrThrow({ where: { id: receivable.id } })).amount_paid.toString();

    await expect(pay({ paid_to_drawer: true, outlet_id: outlet.id })).rejects.toThrow(/Tidak ada laci terbuka/);
    expect(await paid()).toBe("0");
    expect(await prisma.receivablePayment.count({ where: { receivable_id: receivable.id } })).toBe(0);

    const session = await drawer.open(businessId, cashierId, { outlet_id: outlet.id, opening_balance: 100000 });
    await expect(pay({ paid_to_drawer: true, outlet_id: outlet.id, payment_method: "transfer" })).rejects.toThrow(/Hanya cicilan tunai/);
    await pay({ paid_to_drawer: true, outlet_id: outlet.id });
    // Tanpa centang: tercatat sebagai cicilan saja.
    await pay({ amount: 5000 });

    expect(await paid()).toBe("25000");
    const current = await drawer.getOne(businessId, session.id);
    expect(current.summary.expected_balance).toBe("120000.00");
    expect(current.movements).toHaveLength(1);
    expect(current.movements[0].reason).toMatch(/^Cicilan kasbon: Bu Cicil · INV-/);
    await drawer.close(businessId, cashierId, session.id, { closing_balance: 120000 });
  });

  it("batal cicilan: kasbon terbuka lagi, kas keluar lagi selama shift buka; shift tertutup tidak diubah; paralel hanya sekali", async () => {
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Batal Cicilan" } });
    const item = await createItemWithStock("Item Batal Cicilan", 10, 50000, outlet.id);
    const customer = await prisma.customer.create({ data: { business_id: businessId, name: "Pak Batal", credit_limit: 500000 } });
    await prisma.businessSetting.upsert({
      where: { business_id: businessId },
      create: { business_id: businessId, enable_kasbon: true },
      update: { enable_kasbon: true },
    });
    const sale = await service.createTransaction(businessId, cashierId, {
      ...buildDto(item.id, 1, 50000),
      outlet_id: outlet.id,
      customer_id: customer.id,
      payments: [{ payment_channel_id: paymentChannelId, amount: 50000, is_receivable: true }],
    });
    const receivable = await prisma.customerReceivable.findFirstOrThrow({ where: { customer_id: customer.id } });
    const current = () => prisma.customerReceivable.findUniqueOrThrow({ where: { id: receivable.id } });
    const pay = (amount: number) =>
      customers.addReceivablePayment(businessId, customer.id, receivable.id, cashierId, { amount, paid_to_drawer: true, outlet_id: outlet.id });
    const cancel = (paymentId: string, business = businessId) =>
      customers.cancelReceivablePayment(business, customer.id, receivable.id, paymentId, actor(), { reason: "Salah nominal" });

    const session = await drawer.open(businessId, cashierId, { outlet_id: outlet.id, opening_balance: 100000 });
    const first = await pay(20000);
    const second = await pay(30000);
    expect((await current()).status).toBe("paid");
    await expect(cancel(second.id, randomUUID())).rejects.toThrow(NotFoundException);

    const results = await Promise.allSettled([cancel(second.id), cancel(second.id), cancel(second.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(rejectionMessages(results)).toEqual(["Cicilan ini sudah dibatalkan", "Cicilan ini sudah dibatalkan"]);
    expect(await current()).toMatchObject({ status: "partially_paid", amount_paid: new Prisma.Decimal(20000) });
    const open = await drawer.getOne(businessId, session.id);
    expect(open.summary.expected_balance).toBe("120000.00");
    expect(open.movements.filter((m) => m.flow_type === "cash_out")).toHaveLength(1);
    // Barisnya tetap ada sebagai riwayat.
    await expect(prisma.receivablePayment.findUniqueOrThrow({ where: { id: second.id } })).resolves.toMatchObject({
      cancel_reason: "Salah nominal",
      deleted_at: expect.any(Date),
    });
    await expect(
      prisma.auditLog.count({ where: { business_id: businessId, action: "cancel_receivable_payment", entity_id: customer.id } }),
    ).resolves.toBe(1);

    await drawer.close(businessId, cashierId, session.id, { closing_balance: 120000 });
    await expect(cancel(first.id)).resolves.toMatchObject({ paid_to_drawer: true, returned_from_drawer: false });
    expect(await current()).toMatchObject({ status: "outstanding", amount_paid: new Prisma.Decimal(0) });
    expect((await drawer.getOne(businessId, session.id)).movements).toHaveLength(3);
    // Tanpa cicilan aktif, penjualan salah input bisa dibatalkan seperti biasa.
    await prisma.transaction.update({ where: { id: sale.id }, data: { cash_drawer_session_id: null } });
    await expect(service.voidTransaction(businessId, sale.id, "Salah input", actor())).resolves.toMatchObject({ status: "void" });
  });

  it("aturan bayar: QRIS melebihi total ditolak, stok tidak berubah", async () => {
    const item = await createItemWithStock("Item QRIS Lebih", 5);

    await expect(
      service.createTransaction(businessId, cashierId, {
        outlet_id: outletId,
        items: [{ item_id: item.id, quantity: 1 }],
        payments: [{ payment_channel_id: qrisChannelId, amount: 15000 }],
      }),
    ).rejects.toThrow("kembalian hanya bisa dari tunai");
    expect(await stockOf(item.id)).toBe(5);
  });

  it("laci: saldo yang diharapkan = modal + tunai diterima − kembalian (QRIS tidak masuk laci)", async () => {
    const drawerOutlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Laci" } });
    const item = await createItemWithStock("Item Laci", 10, 85000, drawerOutlet.id);
    const session = await drawer.open(businessId, cashierId, { outlet_id: drawerOutlet.id, opening_balance: 200000 });

    const cashSale = await service.createTransaction(businessId, cashierId, {
      outlet_id: drawerOutlet.id,
      items: [{ item_id: item.id, quantity: 1 }],
      payments: [{ payment_channel_id: paymentChannelId, amount: 100000 }],
    });
    expect(cashSale.change_due.toNumber()).toBe(15000);
    expect(cashSale.cash_drawer_session_id).toBe(session.id);
    await service.createTransaction(businessId, cashierId, {
      outlet_id: drawerOutlet.id,
      items: [{ item_id: item.id, quantity: 1 }],
      payments: [{ payment_channel_id: qrisChannelId, amount: 85000 }],
    });

    const closed = await drawer.close(businessId, cashierId, session.id, { closing_balance: 285000 });
    // 200.000 modal + 100.000 diterima − 15.000 kembalian (QRIS 85.000 tidak masuk laci)
    expect(closed.expected_balance!.toNumber()).toBe(285000);
  });

  it("laci: open bill yang dibayar di shift berikutnya tercatat di laci shift berikutnya", async () => {
    const drawerOutlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Laci Shift" } });
    const item = await createItemWithStock("Item Laci Shift", 10, 50000, drawerOutlet.id);

    const shift1 = await drawer.open(businessId, cashierId, { outlet_id: drawerOutlet.id, opening_balance: 0 });
    const bill = await service.openBill(businessId, cashierId, {
      outlet_id: drawerOutlet.id,
      items: [{ item_id: item.id, quantity: 1 }],
    });
    const closedShift1 = await drawer.close(businessId, cashierId, shift1.id, { closing_balance: 0 });
    expect(closedShift1.expected_balance!.toNumber()).toBe(0);

    const shift2 = await drawer.open(businessId, cashierId, { outlet_id: drawerOutlet.id, opening_balance: 0 });
    const paid = await service.closeBill(businessId, cashierId, bill.id, {
      payments: [{ payment_channel_id: paymentChannelId, amount: 50000 }],
    });
    expect(paid.cash_drawer_session_id).toBe(shift2.id);
    const closedShift2 = await drawer.close(businessId, cashierId, shift2.id, { closing_balance: 50000 });
    expect(closedShift2.expected_balance!.toNumber()).toBe(50000);
  });

  it("laci: 20 permintaan buka laci paralel di outlet yang sama → hanya 1 sesi terbuka", async () => {
    const drawerOutlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Laci Paralel" } });
    await warmUpPool();

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => drawer.open(businessId, cashierId, { outlet_id: drawerOutlet.id })),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.cashDrawerSession.count({ where: { outlet_id: drawerOutlet.id, status: "open" } })).toBe(1);
  });

  it("idempotency: 5 request paralel dengan client_ref sama → 1 transaksi, stok berkurang sekali", async () => {
    const item = await createItemWithStock("Item Idempoten", 10);
    const dto: CreateTransactionDto = { ...buildDto(item.id, 1, 10000), client_ref: randomUUID() };

    const results = await Promise.all(
      Array.from({ length: 5 }, () => service.createTransaction(businessId, cashierId, dto)),
    );

    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(await prisma.transaction.count({ where: { business_id: businessId, client_ref: dto.client_ref } })).toBe(1);
    expect(await stockOf(item.id)).toBe(9);

    // Retry belakangan (mis. setelah koneksi pulih) tetap mengembalikan transaksi yang sama.
    const retry = await service.createTransaction(businessId, cashierId, dto);
    expect(retry.id).toBe(results[0].id);
    expect(await stockOf(item.id)).toBe(9);
  });

  it("DB menolak baris stok ganda untuk item tanpa varian (UNIQUE NULLS NOT DISTINCT)", async () => {
    const item = await createItemWithStock("Item Stok Unik", 1);

    await expect(
      prisma.inventory.create({ data: { outlet_id: outletId, item_id: item.id, quantity_on_hand: 5 } }),
    ).rejects.toThrow();
  });

  it("quote = angka yang tersimpan (diskon otomatis + pajak + pembulatan rupiah)", async () => {
    const item = await createItemWithStock("Item Quote", 10, 15230);
    const tax = await prisma.tax.create({ data: { business_id: businessId, name: "PB1 11%", rate: 11 } });
    const discount = await prisma.discount.create({
      data: { business_id: businessId, name: "Promo 5%", discount_type: "percentage", value: 5, scope: "all_items" },
    });
    try {
      const quote = await service.quoteTransaction(businessId, {
        outlet_id: outletId,
        items: [{ item_id: item.id, quantity: 1 }],
      });
      // 15.230 − 762 (5%, dibulatkan) = 14.468; PB1 11% = 1.591,48 → 1.591; total 16.059
      expect(quote.discount_total.toNumber()).toBe(762);
      expect(quote.tax_total.toNumber()).toBe(1591);
      expect(quote.total.toNumber()).toBe(16059);

      const saved = await service.createTransaction(businessId, cashierId, {
        outlet_id: outletId,
        items: [{ item_id: item.id, quantity: 1 }],
        payments: [{ payment_channel_id: qrisChannelId, amount: quote.total.toNumber() }],
      });
      expect(saved.total.toNumber()).toBe(quote.total.toNumber());
      expect(saved.discount_total.toNumber()).toBe(quote.discount_total.toNumber());
      expect(saved.tax_total.toNumber()).toBe(quote.tax_total.toNumber());
    } finally {
      // Pajak & diskon aktif memengaruhi total di test lain — selalu dibersihkan.
      await prisma.tax.update({ where: { id: tax.id }, data: { is_active: false } });
      await prisma.discount.update({ where: { id: discount.id }, data: { is_active: false } });
    }
  });
  // ===================================================================
  // Void & batal open bill (Sprint 2)
  // ===================================================================

  const actor = () => ({ userId: cashierId, ip: "127.0.0.1" });

  it("void penjualan: stok item & bahan resep kembali, laci tidak menghitungnya, pelanggan & poin dibalik, audit tercatat", async () => {
    const voidOutlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Void" } });
    const ingredient = await createItemWithStock("Bahan Resep Void", 100, 1000, voidOutlet.id);
    const plain = await createItemWithStock("Item Void", 10, 20000, voidOutlet.id);
    const recipeItem = await prisma.item.create({
      data: { business_id: businessId, name: "Menu Resep Void", base_price: 30000, use_recipe: true, track_stock: false },
    });
    await prisma.recipe.create({ data: { item_id: recipeItem.id, ingredient_item_id: ingredient.id, quantity_used: 3 } });
    const customer = await prisma.customer.create({ data: { business_id: businessId, name: "Pelanggan Void" } });
    await prisma.businessSetting.upsert({
      where: { business_id: businessId },
      create: { business_id: businessId, enable_loyalty: true },
      update: { enable_loyalty: true },
    });
    await prisma.loyaltyProgram.upsert({
      where: { business_id: businessId },
      create: { business_id: businessId, points_per_amount: 10000 },
      update: { is_active: true, points_per_amount: 10000 },
    });
    const session = await drawer.open(businessId, cashierId, { outlet_id: voidOutlet.id, opening_balance: 100000 });
    try {
      const sale = await service.createTransaction(businessId, cashierId, {
        outlet_id: voidOutlet.id,
        customer_id: customer.id,
        items: [
          { item_id: plain.id, quantity: 2 },
          { item_id: recipeItem.id, quantity: 1 },
        ],
        payments: [{ payment_channel_id: paymentChannelId, amount: 100000 }],
      });
      expect(await stockOf(plain.id, voidOutlet.id)).toBe(8);
      expect(await stockOf(ingredient.id, voidOutlet.id)).toBe(97);
      expect((await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).loyalty_points).toBe(7);

      const voided = await service.voidTransaction(businessId, sale.id, "Salah input pesanan", actor());
      expect(voided.status).toBe("void");
      expect(voided.void_reason).toBe("Salah input pesanan");
      expect(voided.voided_by).toBe(cashierId);
      expect(await stockOf(plain.id, voidOutlet.id)).toBe(10);
      expect(await stockOf(ingredient.id, voidOutlet.id)).toBe(100);

      const restored = await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } });
      expect(restored.total_spent.toNumber()).toBe(0);
      expect(restored.visit_count).toBe(0);
      expect(restored.loyalty_points).toBe(0);

      const audit = await prisma.auditLog.findMany({ where: { entity_type: "transaction", entity_id: sale.id } });
      expect(audit).toHaveLength(1);
      expect(audit[0].action).toBe("void_transaction");
      expect(audit[0].user_id).toBe(cashierId);

      // Penjualan 70.000 dibayar 100.000 (kembalian 30.000) sudah di-void → laci tetap modal awal.
      const closed = await drawer.close(businessId, cashierId, session.id, { closing_balance: 100000 });
      expect(closed.expected_balance!.toNumber()).toBe(100000);
    } finally {
      await prisma.businessSetting.update({ where: { business_id: businessId }, data: { enable_loyalty: false } });
    }
  });

  it("void tanpa shift laci hanya di hari penjualan; hari yang sudah lewat → refund", async () => {
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Void Tanpa Laci" } });
    const item = await createItemWithStock("Item Void Tanpa Laci", 10, 10000, outlet.id);
    const dto = { ...buildDto(item.id, 1, 10000), outlet_id: outlet.id };
    const today = await service.createTransaction(businessId, cashierId, dto);
    const old = await service.createTransaction(businessId, cashierId, dto);
    expect(old.cash_drawer_session_id).toBeNull();
    await prisma.transaction.update({ where: { id: old.id }, data: { completed_at: new Date(Date.now() - 2 * 86_400_000) } });

    await expect(service.voidTransaction(businessId, old.id, "Terlambat", actor())).rejects.toThrow(/hari yang sama/);
    expect((await stockOf(item.id, outlet.id)).toString()).toBe("8");
    await expect(service.voidTransaction(businessId, today.id, "Salah input", actor())).resolves.toMatchObject({ status: "void" });
    expect((await stockOf(item.id, outlet.id)).toString()).toBe("9");
  });

  it("bahan resep yang stoknya tidak dilacak dilewati, bukan menggagalkan penjualan", async () => {
    const stocked = await createItemWithStock("Bahan Dilacak", 10, 1000);
    const untracked = await prisma.item.create({ data: { business_id: businessId, name: "Air Isi Ulang", track_stock: false } });
    const menu = await prisma.item.create({
      data: { business_id: businessId, name: "Menu Resep Campur", base_price: 5000, track_stock: false, use_recipe: true },
    });
    await prisma.recipe.createMany({
      data: [stocked.id, untracked.id].map((id) => ({ item_id: menu.id, ingredient_item_id: id, quantity_used: 2 })),
    });

    await expect(service.createTransaction(businessId, cashierId, buildDto(menu.id, 1, 5000))).resolves.toMatchObject({ status: "completed" });
    expect((await stockOf(stocked.id)).toString()).toBe("8");
  });

  it("email akun aktif unik lintas bisnis di database, tanpa membedakan huruf; akun terhapus tidak dihitung", async () => {
    const other = await prisma.business.create({ data: { name: `Email Unik ${Date.now()}` } });
    const email = `unik-${randomUUID()}@integration.test`;
    const create = (business_id: string, value: string, deleted_at: Date | null = null) =>
      prisma.user.create({ data: { business_id, name: "U", email: value, password_hash: "x", deleted_at } });
    try {
      await create(other.id, email, new Date());
      await create(businessId, email);
      const error = await create((await prisma.business.create({ data: { name: "Email Unik 2" } })).id, email.toUpperCase()).catch((e) => e);
      expect(error.code).toBe("P2002");
      expect(toHttpException(error)?.message).toBe("Email sudah terdaftar");
    } finally {
      await prisma.user.deleteMany({ where: { email: { equals: email, mode: "insensitive" } } });
      await prisma.business.deleteMany({ where: { OR: [{ id: other.id }, { name: "Email Unik 2" }] } });
    }
  });

  it("void ditolak setelah shift laci transaksi itu ditutup; stok tidak berubah", async () => {
    const shiftOutlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Void Shift" } });
    const item = await createItemWithStock("Item Void Shift", 10, 10000, shiftOutlet.id);
    const session = await drawer.open(businessId, cashierId, { outlet_id: shiftOutlet.id, opening_balance: 0 });
    const sale = await service.createTransaction(businessId, cashierId, {
      outlet_id: shiftOutlet.id,
      items: [{ item_id: item.id, quantity: 1 }],
      payments: [{ payment_channel_id: paymentChannelId, amount: 10000 }],
    });
    await drawer.close(businessId, cashierId, session.id, { closing_balance: 10000 });

    await expect(service.voidTransaction(businessId, sale.id, "Terlambat", actor())).rejects.toThrow(ConflictException);
    expect(await stockOf(item.id, shiftOutlet.id)).toBe(9);
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: sale.id } })).status).toBe("completed");
  });

  it("batal open bill: stok dari open & tambah pesanan kembali, meja tersedia lagi", async () => {
    const table = await prisma.diningTable.create({ data: { outlet_id: outletId, name: `Meja Void ${Date.now()}` } });
    const item = await createItemWithStock("Item Bill Void", 10);
    const bill = await service.openBill(businessId, cashierId, {
      outlet_id: outletId,
      dining_table_id: table.id,
      items: [{ item_id: item.id, quantity: 3 }],
    });
    await service.addBillItems(businessId, cashierId, bill.id, { items: [{ item_id: item.id, quantity: 2 }] });
    expect(await stockOf(item.id)).toBe(5);
    expect((await prisma.diningTable.findUniqueOrThrow({ where: { id: table.id } })).status).toBe("occupied");

    const cancelled = await service.voidTransaction(businessId, bill.id, "Tamu batal pesan", actor());
    expect(cancelled.status).toBe("void");
    expect(await stockOf(item.id)).toBe(10);
    expect((await prisma.diningTable.findUniqueOrThrow({ where: { id: table.id } })).status).toBe("available");
    expect((await service.listOpenBills(businessId, outletId)).some((b) => b.id === bill.id)).toBe(false);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entity_id: bill.id } });
    expect(audit.action).toBe("cancel_open_bill");
  });

  it("pindah meja: meja lama tersedia, baru terisi; meja terisi/nonaktif ditolak; order ditahan bisa didudukkan", async () => {
    const stamp = Date.now();
    const [a, b, c, off] = await Promise.all(
      ["A", "B", "C", "Off"].map((n) => prisma.diningTable.create({ data: { outlet_id: outletId, name: `Meja Pindah ${n} ${stamp}` } })),
    );
    await prisma.diningTable.update({ where: { id: off.id }, data: { status: "inactive" } });
    const statusOf = async (id: string) => (await prisma.diningTable.findUniqueOrThrow({ where: { id } })).status;

    const billA = await service.openBill(businessId, cashierId, { outlet_id: outletId, dining_table_id: a.id, guest_count: 2 });
    const billC = await service.openBill(businessId, cashierId, { outlet_id: outletId, dining_table_id: c.id });
    await expect(service.openBill(businessId, cashierId, { outlet_id: outletId, dining_table_id: off.id })).rejects.toThrow("nonaktif");

    const moved = await service.updateBillSeating(businessId, billA.id, { dining_table_id: b.id, guest_count: 5 });
    expect(moved.dining_table_id).toBe(b.id);
    expect(moved.guest_count).toBe(5);
    expect(await statusOf(a.id)).toBe("available");
    expect(await statusOf(b.id)).toBe("occupied");

    await expect(service.updateBillSeating(businessId, billA.id, { dining_table_id: c.id })).rejects.toThrow("dipakai");
    await expect(service.updateBillSeating(businessId, billA.id, { dining_table_id: off.id })).rejects.toThrow("nonaktif");
    expect(await statusOf(b.id)).toBe("occupied");

    // Dua bill bertukar arah secara paralel: satu berhasil, satu ditolak, tidak deadlock.
    await warmUpPool(4);
    const swap = await Promise.allSettled([
      service.updateBillSeating(businessId, billA.id, { dining_table_id: a.id }),
      service.updateBillSeating(businessId, billC.id, { dining_table_id: a.id }),
    ]);
    expect(swap.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(rejectionMessages(swap).every((m) => m.includes("dipakai"))).toBe(true);
    const occupiedNow = await prisma.diningTable.count({ where: { id: { in: [a.id, b.id, c.id] }, status: "occupied" } });
    expect(occupiedNow).toBe(2);

    // Order ditahan tanpa meja → didudukkan ke meja kosong, jadi dine-in.
    const free = (await prisma.diningTable.findMany({ where: { id: { in: [a.id, b.id, c.id] }, status: "available" } }))[0];
    const held = await service.openBill(businessId, cashierId, { outlet_id: outletId });
    const seated = await service.updateBillSeating(businessId, held.id, { dining_table_id: free.id });
    expect(seated.order_type).toBe("dine_in");
    expect(await statusOf(free.id)).toBe("occupied");

    for (const bill of [billA, billC, held]) await service.voidTransaction(businessId, bill.id, "uji pindah meja", actor());
    expect(await prisma.diningTable.count({ where: { id: { in: [a.id, b.id, c.id] }, status: "occupied" } })).toBe(0);
  });

  it("order tanpa pelanggan: voucher berbatas butuh pelanggan yang dipilih saat bayar, lalu batasnya berlaku", async () => {
    const item = await createItemWithStock("Item Voucher Order", 10);
    const voucher = await prisma.voucher.create({
      data: { business_id: businessId, code: `ORDER${Date.now()}`, discount_type: "fixed_amount", value: 1000, per_customer_limit: 1 },
    });
    const customer = await prisma.customer.create({ data: { business_id: businessId, name: "Pelanggan Order" } });
    const open = () => service.openBill(businessId, cashierId, { outlet_id: outletId, items: [{ item_id: item.id, quantity: 1 }] });
    const payments = [{ payment_channel_id: paymentChannelId, amount: 9000 }];
    const bill = await open();

    await expect(service.quoteBill(businessId, bill.id, { voucher_code: voucher.code })).rejects.toThrow(/pilih pelanggan dulu/);
    await expect(service.closeBill(businessId, cashierId, bill.id, { voucher_code: voucher.code, payments })).rejects.toThrow(/pilih pelanggan dulu/);
    await expect(service.closeBill(businessId, cashierId, bill.id, { customer_id: randomUUID(), payments })).rejects.toThrow(NotFoundException);
    const quote = await service.quoteBill(businessId, bill.id, { voucher_code: voucher.code, customer_id: customer.id });
    expect(quote.total.toString()).toBe("9000");

    const paid = await service.closeBill(businessId, cashierId, bill.id, { voucher_code: voucher.code, customer_id: customer.id, payments });
    expect(paid.customer_id).toBe(customer.id);
    await expect(prisma.voucherRedemption.findFirstOrThrow({ where: { transaction_id: paid.id } })).resolves.toMatchObject({ customer_id: customer.id });
    await expect(prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).resolves.toMatchObject({ visit_count: 1 });

    const second = await open();
    await expect(service.quoteBill(businessId, second.id, { voucher_code: voucher.code, customer_id: customer.id })).rejects.toThrow(/maksimal oleh pelanggan/);
    // Pelanggan yang sudah melekat tidak bisa diganti lewat pembayaran.
    const owned = await service.openBill(businessId, cashierId, { outlet_id: outletId, customer_id: customer.id, items: [{ item_id: item.id, quantity: 1 }] });
    const other = await prisma.customer.create({ data: { business_id: businessId, name: "Orang Lain" } });
    await expect(service.closeBill(businessId, cashierId, owned.id, { customer_id: other.id, payments: [{ payment_channel_id: paymentChannelId, amount: 10000 }] })).rejects.toThrow("sudah punya pelanggan");
  });

  it("void mengembalikan kuota voucher (usage_count & batas per pelanggan)", async () => {
    const voucher = await prisma.voucher.create({
      data: {
        business_id: businessId,
        code: `VOID${Date.now()}`.slice(0, 30),
        discount_type: "fixed_amount",
        value: 1000,
        usage_limit: 5,
        per_customer_limit: 1,
      },
    });
    const customer = await prisma.customer.create({ data: { business_id: businessId, name: "Pelanggan Voucher Void" } });
    const item = await createItemWithStock("Item Voucher Void", 10);
    const saleWithVoucher = () =>
      service.createTransaction(businessId, cashierId, {
        outlet_id: outletId,
        customer_id: customer.id,
        voucher_code: voucher.code,
        items: [{ item_id: item.id, quantity: 1 }],
        payments: [{ payment_channel_id: paymentChannelId, amount: 9000 }],
      });

    const first = await saleWithVoucher();
    await expect(saleWithVoucher()).rejects.toThrow(/sudah dipakai maksimal/);

    await service.voidTransaction(businessId, first.id, "Voucher salah pelanggan", actor());
    expect((await prisma.voucher.findUniqueOrThrow({ where: { id: voucher.id } })).usage_count).toBe(0);

    await saleWithVoucher();
    expect((await prisma.voucher.findUniqueOrThrow({ where: { id: voucher.id } })).usage_count).toBe(1);
  });

  it("void kasbon: belum dicicil → written_off; sudah dicicil → ditolak", async () => {
    await prisma.businessSetting.upsert({
      where: { business_id: businessId },
      create: { business_id: businessId, enable_kasbon: true },
      update: { enable_kasbon: true },
    });
    const customer = await prisma.customer.create({
      data: { business_id: businessId, name: "Pelanggan Kasbon Void", credit_limit: 100000 },
    });
    const item = await createItemWithStock("Item Kasbon Void", 10);
    const kasbonSale = () =>
      service.createTransaction(businessId, cashierId, {
        outlet_id: outletId,
        customer_id: customer.id,
        items: [{ item_id: item.id, quantity: 1 }],
        payments: [{ payment_channel_id: paymentChannelId, amount: 10000, is_receivable: true }],
      });

    const unpaid = await kasbonSale();
    await service.voidTransaction(businessId, unpaid.id, "Batal belanja", actor());
    const writtenOff = await prisma.customerReceivable.findFirstOrThrow({ where: { transaction_id: unpaid.id } });
    expect(writtenOff.status).toBe("written_off");

    const paidPartly = await kasbonSale();
    const receivable = await prisma.customerReceivable.findFirstOrThrow({ where: { transaction_id: paidPartly.id } });
    await customers.addReceivablePayment(businessId, customer.id, receivable.id, cashierId, { amount: 4000 });
    await expect(service.voidTransaction(businessId, paidPartly.id, "Batal", actor())).rejects.toThrow(/sudah dicicil/);
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: paidPartly.id } })).status).toBe("completed");
  });

  it("konkurensi: 5 void paralel untuk transaksi yang sama → tepat 1 sukses, stok bertambah sekali", async () => {
    const item = await createItemWithStock("Item Void Paralel", 10);
    const sale = await service.createTransaction(businessId, cashierId, buildDto(item.id, 4, 40000));
    await warmUpPool();

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => service.voidTransaction(businessId, sale.id, "Void paralel", actor())),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(rejected.every((r) => r.reason instanceof BadRequestException)).toBe(true);
    expect(await stockOf(item.id)).toBe(10);
    expect(await prisma.stockMovement.count({ where: { reference_id: sale.id, movement_type: "return_in" } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { entity_id: sale.id } })).toBe(1);
  });

  it("deadlock: void & penjualan baru paralel atas item yang sama (urutan berlawanan), berulang → tidak ada yang gagal", async () => {
    const itemA = await createItemWithStock("Item Void Kunci A", 1000);
    const itemB = await createItemWithStock("Item Void Kunci B", 1000);
    const twoItems = (first: string, second: string): CreateTransactionDto => ({
      outlet_id: outletId,
      items: [
        { item_id: first, quantity: 1 },
        { item_id: second, quantity: 1 },
      ],
      payments: [{ payment_channel_id: paymentChannelId, amount: 20000 }],
    });
    const sales = [];
    for (let i = 0; i < 10; i++) sales.push(await service.createTransaction(businessId, cashierId, twoItems(itemA.id, itemB.id)));
    await warmUpPool();

    const results = await Promise.allSettled(
      sales.flatMap((sale) => [
        service.voidTransaction(businessId, sale.id, "Uji kunci", actor()),
        service.createTransaction(businessId, cashierId, twoItems(itemB.id, itemA.id)),
      ]),
    );

    expect(rejectionMessages(results)).toEqual([]);
    // 1000 − 10 (dijual) + 10 (void) − 10 (penjualan paralel) = 990
    expect(await stockOf(itemA.id)).toBe(990);
    expect(await stockOf(itemB.id)).toBe(990);
  });

  it("riwayat: daftar hari ini memuat penjualan selesai & void, tidak memuat open bill", async () => {
    const historyOutlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Riwayat" } });
    const item = await createItemWithStock("Item Riwayat", 10, 10000, historyOutlet.id);
    const sale = (qty: number) =>
      service.createTransaction(businessId, cashierId, {
        outlet_id: historyOutlet.id,
        items: [{ item_id: item.id, quantity: qty }],
        payments: [{ payment_channel_id: paymentChannelId, amount: qty * 10000 }],
      });
    const kept = await sale(1);
    const voided = await sale(2);
    await service.voidTransaction(businessId, voided.id, "Uji riwayat", actor());
    await service.openBill(businessId, cashierId, { outlet_id: historyOutlet.id, items: [{ item_id: item.id, quantity: 1 }] });

    const list = await service.listTransactions(businessId, historyOutlet.id);
    expect(list.map((t) => t.id)).toEqual([voided.id, kept.id]);
    expect(list[0].status).toBe("void");
    expect(list[0].void_reason).toBe("Uji riwayat");
  });
  // ===================================================================
  // Refund sebagian/penuh (Sprint 2 tahap 2)
  // ===================================================================

  const refundActor = () => ({ userId: cashierId, ip: "127.0.0.1" });
  const refundLines = (lines: Array<[string, number, boolean?]>) =>
    lines.map(([transaction_item_id, quantity, restock]) => ({ transaction_item_id, quantity, restock }));
  const lineOf = (sale: { items: Array<{ id: string; item_id: string | null }> }, itemId: string) =>
    sale.items.find((i) => i.item_id === itemId)!.id;

  it("refund lintas shift: laci lama tetap, laci baru berkurang; barang fisik kembali ke stok, menu resep tidak; Σ refund = total", async () => {
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Refund" } });
    const physical = await createItemWithStock("Barang Refund", 10, 15230, outlet.id);
    const ingredient = await createItemWithStock("Bahan Refund", 100, 1000, outlet.id);
    const menu = await prisma.item.create({
      data: { business_id: businessId, name: "Menu Refund", base_price: 10000, use_recipe: true, track_stock: false },
    });
    await prisma.recipe.create({ data: { item_id: menu.id, ingredient_item_id: ingredient.id, quantity_used: 2 } });
    const tax = await prisma.tax.create({ data: { business_id: businessId, name: "PB1 Refund", rate: 11 } });
    try {
      const items = [
        { item_id: physical.id, quantity: 3 },
        { item_id: menu.id, quantity: 1 },
      ];
      const quote = await service.quoteTransaction(businessId, { outlet_id: outlet.id, items });
      const total = quote.total.toNumber();

      const shift1 = await drawer.open(businessId, cashierId, { outlet_id: outlet.id, opening_balance: 0 });
      const sale = await service.createTransaction(businessId, cashierId, {
        outlet_id: outlet.id,
        items,
        payments: [{ payment_channel_id: paymentChannelId, amount: total }],
      });
      const closed1 = await drawer.close(businessId, cashierId, shift1.id, { closing_balance: total });
      expect(closed1.expected_balance!.toNumber()).toBe(total);
      const shift2 = await drawer.open(businessId, cashierId, { outlet_id: outlet.id, opening_balance: 200000 });

      const quoted = await service.quoteRefund(businessId, sale.id, { lines: refundLines([[lineOf(sale, physical.id), 1]]) });
      const first = await service.refundTransaction(
        businessId,
        sale.id,
        { lines: refundLines([[lineOf(sale, physical.id), 1]]), payment_channel_id: paymentChannelId, reason: "Retur 1" },
        refundActor(),
      );
      expect(first.transaction_type).toBe("refund");
      expect(first.transaction_number.startsWith("RFD-")).toBe(true);
      expect(first.reference_transaction_id).toBe(sale.id);
      expect(first.cash_drawer_session_id).toBe(shift2.id);
      expect(first.total.toNumber()).toBe(-quoted.amount.toNumber());
      expect(await stockOf(physical.id, outlet.id)).toBe(8);
      expect((await prisma.transaction.findUniqueOrThrow({ where: { id: sale.id } })).status).toBe("partially_refunded");

      const rest = await service.refundTransaction(
        businessId,
        sale.id,
        {
          lines: refundLines([
            [lineOf(sale, physical.id), 2],
            [lineOf(sale, menu.id), 1, true], // restock diminta tapi menu resep tidak dikembalikan
          ]),
          payment_channel_id: paymentChannelId,
          reason: "Retur sisa",
        },
        refundActor(),
      );
      expect(await stockOf(physical.id, outlet.id)).toBe(10);
      expect(await stockOf(ingredient.id, outlet.id)).toBe(98);
      const original = await service.getTransactionById(businessId, sale.id);
      expect(original.status).toBe("refunded");
      expect(original.refund_transactions).toHaveLength(2);
      expect(first.total.plus(rest.total).negated().toNumber()).toBe(total);

      // Laci lama tidak tersentuh; laci baru = modal − seluruh refund tunai.
      expect((await prisma.cashDrawerSession.findUniqueOrThrow({ where: { id: shift1.id } })).expected_balance!.toNumber()).toBe(total);
      const closed2 = await drawer.close(businessId, cashierId, shift2.id, { closing_balance: 200000 - total });
      expect(closed2.expected_balance!.toNumber()).toBe(200000 - total);

      expect(await prisma.auditLog.count({ where: { entity_id: sale.id, action: "refund_transaction" } })).toBe(2);
      await expect(
        service.refundTransaction(
          businessId,
          sale.id,
          { lines: refundLines([[lineOf(sale, physical.id), 1]]), payment_channel_id: paymentChannelId, reason: "Lagi" },
          refundActor(),
        ),
      ).rejects.toThrow(BadRequestException);
    } finally {
      await prisma.tax.update({ where: { id: tax.id }, data: { is_active: false } });
    }
  });

  it("refund: qty melebihi sisa ditolak; QRIS tidak menyentuh laci; tunai tanpa shift buka → 409; void setelah refund ditolak", async () => {
    const item = await createItemWithStock("Item Refund Aturan", 10);
    const sale = await service.createTransaction(businessId, cashierId, buildDto(item.id, 2, 20000));
    const line = lineOf(sale, item.id);

    await expect(
      service.refundTransaction(
        businessId,
        sale.id,
        { lines: refundLines([[line, 3]]), payment_channel_id: qrisChannelId, reason: "Kebanyakan" },
        refundActor(),
      ),
    ).rejects.toThrow(/melebihi sisa/);
    await expect(
      service.refundTransaction(
        businessId,
        sale.id,
        { lines: refundLines([[line, 1]]), payment_channel_id: paymentChannelId, reason: "Tunai tanpa shift" },
        refundActor(),
      ),
    ).rejects.toThrow(ConflictException);

    const viaQris = await service.refundTransaction(
      businessId,
      sale.id,
      { lines: refundLines([[line, 1]]), payment_channel_id: qrisChannelId, reason: "Retur QRIS" },
      refundActor(),
    );
    expect(viaQris.payments[0].channel_name_snapshot).toBe("QRIS");
    expect(viaQris.payments[0].amount.toNumber()).toBe(-10000);
    expect(viaQris.cash_drawer_session_id).toBeNull();

    await expect(service.voidTransaction(businessId, sale.id, "Coba void", actor())).rejects.toThrow(BadRequestException);
  });

  it("refund kasbon: sisa piutang dikurangi dulu, sisanya dibayar tunai dari laci", async () => {
    await prisma.businessSetting.upsert({
      where: { business_id: businessId },
      create: { business_id: businessId, enable_kasbon: true },
      update: { enable_kasbon: true },
    });
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Refund Kasbon" } });
    const item = await createItemWithStock("Item Refund Kasbon", 10, 30000, outlet.id);
    const customer = await prisma.customer.create({
      data: { business_id: businessId, name: "Pelanggan Refund Kasbon", credit_limit: 100000 },
    });
    const shift = await drawer.open(businessId, cashierId, { outlet_id: outlet.id, opening_balance: 50000 });
    const sale = await service.createTransaction(businessId, cashierId, {
      outlet_id: outlet.id,
      customer_id: customer.id,
      items: [{ item_id: item.id, quantity: 1 }],
      payments: [
        { payment_channel_id: paymentChannelId, amount: 10000 },
        { payment_channel_id: paymentChannelId, amount: 20000, is_receivable: true },
      ],
    });

    const refund = await service.refundTransaction(
      businessId,
      sale.id,
      { lines: refundLines([[lineOf(sale, item.id), 1]]), payment_channel_id: paymentChannelId, reason: "Batal beli" },
      refundActor(),
    );

    const receivable = await prisma.customerReceivable.findFirstOrThrow({ where: { transaction_id: sale.id } });
    expect(receivable.amount.toNumber()).toBe(0);
    expect(receivable.status).toBe("paid");
    const cashOut = refund.payments.find((p) => !p.is_receivable)!;
    expect(cashOut.amount.toNumber()).toBe(-10000);
    expect(refund.payments.find((p) => p.is_receivable)!.amount.toNumber()).toBe(-20000);
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).total_spent.toNumber()).toBe(0);

    // Laci: 50.000 + 10.000 tunai diterima − 10.000 dikembalikan = 50.000
    const closed = await drawer.close(businessId, cashierId, shift.id, { closing_balance: 50000 });
    expect(closed.expected_balance!.toNumber()).toBe(50000);
  });

  it("refund membalik poin loyalty secara prorata", async () => {
    const customer = await prisma.customer.create({ data: { business_id: businessId, name: "Pelanggan Poin Refund" } });
    const item = await createItemWithStock("Item Poin Refund", 10, 10000);
    await prisma.businessSetting.update({ where: { business_id: businessId }, data: { enable_loyalty: true } });
    await prisma.loyaltyProgram.upsert({
      where: { business_id: businessId },
      create: { business_id: businessId, points_per_amount: 10000 },
      update: { is_active: true, points_per_amount: 10000 },
    });
    try {
      const sale = await service.createTransaction(businessId, cashierId, {
        outlet_id: outletId,
        customer_id: customer.id,
        items: [{ item_id: item.id, quantity: 10 }],
        payments: [{ payment_channel_id: qrisChannelId, amount: 100000 }],
      });
      const points = async () => (await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).loyalty_points;
      expect(await points()).toBe(10);
      const line = lineOf(sale, item.id);

      await service.refundTransaction(
        businessId,
        sale.id,
        { lines: refundLines([[line, 3]]), payment_channel_id: qrisChannelId, reason: "Retur 3" },
        refundActor(),
      );
      expect(await points()).toBe(7);
      await service.refundTransaction(
        businessId,
        sale.id,
        { lines: refundLines([[line, 7]]), payment_channel_id: qrisChannelId, reason: "Retur sisa" },
        refundActor(),
      );
      expect(await points()).toBe(0);
    } finally {
      await prisma.businessSetting.update({ where: { business_id: businessId }, data: { enable_loyalty: false } });
    }
  });

  it("laporan bersih setelah refund (penjualan harian, item terlaris, metode bayar)", async () => {
    const reports = new ReportService(prisma);
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Laporan Refund" } });
    const item = await createItemWithStock("Item Laporan Refund", 10, 10000, outlet.id);
    const shift = await drawer.open(businessId, cashierId, { outlet_id: outlet.id, opening_balance: 0 });
    const sale = await service.createTransaction(businessId, cashierId, {
      outlet_id: outlet.id,
      items: [{ item_id: item.id, quantity: 2 }],
      payments: [{ payment_channel_id: paymentChannelId, amount: 20000 }],
    });
    await service.refundTransaction(
      businessId,
      sale.id,
      { lines: refundLines([[lineOf(sale, item.id), 1]]), payment_channel_id: paymentChannelId, reason: "Retur laporan" },
      refundActor(),
    );

    const daily = await reports.dailySales(businessId, { outlet_id: outlet.id });
    expect(daily).toHaveLength(1);
    expect(daily[0].gross_sales.toNumber()).toBe(10000);
    expect(daily[0].transaction_count).toBe(1);
    const top = await reports.topItems(businessId, { outlet_id: outlet.id });
    expect(new Prisma.Decimal(top[0].total_qty!).toNumber()).toBe(1);
    const methods = await reports.paymentMethods(businessId, { outlet_id: outlet.id });
    expect(new Prisma.Decimal(methods[0].total_amount!).toNumber()).toBe(10000);
    await drawer.close(businessId, cashierId, shift.id, { closing_balance: 10000 });
  });

  it("konkurensi: 5 refund paralel atas unit terakhir → tepat 1 sukses; client_ref sama → 1 refund", async () => {
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Refund Paralel" } });
    const item = await createItemWithStock("Item Refund Paralel", 5, 10000, outlet.id);
    await drawer.open(businessId, cashierId, { outlet_id: outlet.id, opening_balance: 0 });
    const saleOf = () =>
      service.createTransaction(businessId, cashierId, {
        outlet_id: outlet.id,
        items: [{ item_id: item.id, quantity: 1 }],
        payments: [{ payment_channel_id: paymentChannelId, amount: 10000 }],
      });
    const sale = await saleOf();
    await warmUpPool();

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        service.refundTransaction(
          businessId,
          sale.id,
          { lines: refundLines([[lineOf(sale, item.id), 1]]), payment_channel_id: paymentChannelId, reason: "Paralel" },
          refundActor(),
        ),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await stockOf(item.id, outlet.id)).toBe(5);

    const sale2 = await saleOf();
    const clientRef = randomUUID();
    const same = await Promise.all(
      Array.from({ length: 3 }, () =>
        service.refundTransaction(
          businessId,
          sale2.id,
          {
            client_ref: clientRef,
            lines: refundLines([[lineOf(sale2, item.id), 1]]),
            payment_channel_id: paymentChannelId,
            reason: "Retry",
          },
          refundActor(),
        ),
      ),
    );
    expect(new Set(same.map((r) => r.id)).size).toBe(1);
    expect(await prisma.transaction.count({ where: { reference_transaction_id: sale2.id } })).toBe(1);
  });
  // ===================================================================
  // Sprint 3: opsi item, struk publik, outlet baru, laporan
  // ===================================================================

  it("opsi item: varian + modifier wajib + harga bebas tersimpan sebagai snapshot", async () => {
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Opsi" } });
    const menu = await prisma.item.create({ data: { business_id: businessId, name: "Mie Opsi", base_price: 15000, track_stock: false } });
    const large = await prisma.itemVariant.create({ data: { item_id: menu.id, name: "Jumbo", price_adjustment: 5000 } });
    const group = await prisma.modifierGroup.create({
      data: { business_id: businessId, name: "Level Pedas Uji", is_required: true, min_select: 1, max_select: 1 },
    });
    const spicy = await prisma.modifier.create({ data: { modifier_group_id: group.id, name: "Pedas", price_adjustment: 1000 } });
    await prisma.itemModifierGroup.create({ data: { item_id: menu.id, modifier_group_id: group.id } });
    const custom = await prisma.item.create({
      data: { business_id: businessId, name: "Jasa Bebas", base_price: 0, pricing_type: "open", track_stock: false },
    });

    await expect(
      service.createTransaction(businessId, cashierId, {
        outlet_id: outlet.id,
        items: [{ item_id: menu.id, variant_id: large.id, quantity: 1 }],
        payments: [{ payment_channel_id: qrisChannelId, amount: 20000 }],
      }),
    ).rejects.toThrow(/wajib memilih modifier/);

    const sale = await service.createTransaction(businessId, cashierId, {
      outlet_id: outlet.id,
      items: [
        { item_id: menu.id, variant_id: large.id, modifier_ids: [spicy.id], quantity: 2, notes: "tanpa sayur" },
        { item_id: custom.id, unit_price: 12500, quantity: 1 },
      ],
      payments: [{ payment_channel_id: qrisChannelId, amount: 54500 }],
    });
    const mie = sale.items.find((i) => i.item_id === menu.id)!;
    expect(mie.variant_name_snapshot).toBe("Jumbo");
    expect(mie.unit_price.toNumber()).toBe(21000); // 15.000 + 5.000 + 1.000
    expect(mie.modifiers.map((m) => m.modifier_name_snapshot)).toEqual(["Pedas"]);
    expect(mie.notes).toBe("tanpa sayur");
    expect(sale.total.toNumber()).toBe(54500);
  });

  it("struk publik: token unik per transaksi, struk terbaca lewat token tanpa data pelanggan/kasir", async () => {
    const publicReceipts = new PublicReceiptService(prisma);
    const item = await createItemWithStock("Item Struk Publik", 10);
    const customer = await prisma.customer.create({ data: { business_id: businessId, name: "Rahasia Pelanggan" } });
    const a = await service.createTransaction(businessId, cashierId, { ...buildDto(item.id, 1, 10000), customer_id: customer.id });
    const b = await service.createTransaction(businessId, cashierId, buildDto(item.id, 1, 10000));

    expect(a.receipt_token).toMatch(/^[0-9a-f]{32}$/);
    expect(a.receipt_token).not.toBe(b.receipt_token);

    const receipt = await publicReceipts.getReceipt(a.receipt_token);
    expect(receipt.transaction_number).toBe(a.transaction_number);
    expect(receipt.items[0].name).toBe("Item Struk Publik");
    expect(JSON.stringify(receipt)).not.toContain("Rahasia Pelanggan");
    expect(JSON.stringify(receipt)).not.toContain(a.id);
    await expect(publicReceipts.getReceipt("f".repeat(32))).rejects.toThrow(NotFoundException);
  });

  it("outlet baru langsung punya baris stok (item & varian) dan bisa menjual", async () => {
    const outlets = new OutletService(prisma);
    const item = await createItemWithStock("Item Outlet Baru", 5);
    const sized = await prisma.item.create({ data: { business_id: businessId, name: "Kaos Outlet Baru", base_price: 50000 } });
    const sizeM = await prisma.itemVariant.create({ data: { item_id: sized.id, name: "M" } });

    const outlet = await outlets.create(businessId, { name: "Cabang Baru Uji" });
    const rows = await prisma.inventory.findMany({ where: { outlet_id: outlet.id, item_id: { in: [item.id, sized.id] } } });
    expect(rows.map((r) => `${r.item_id === item.id ? "item" : "kaos"}:${r.variant_id === sizeM.id ? "M" : "-"}`).sort()).toEqual([
      "item:-",
      "kaos:-",
      "kaos:M",
    ]);

    await prisma.inventory.updateMany({ where: { outlet_id: outlet.id, item_id: item.id }, data: { quantity_on_hand: 3 } });
    const sale = await service.createTransaction(businessId, cashierId, {
      outlet_id: outlet.id,
      items: [{ item_id: item.id, quantity: 1 }],
      payments: [{ payment_channel_id: qrisChannelId, amount: 10000 }],
    });
    expect(sale.status).toBe("completed");
    expect(await stockOf(item.id, outlet.id)).toBe(2);
  });

  it("laporan: open bill dibayar hari ini masuk hari ini (completed_at); laba kotor tanpa pajak", async () => {
    const reports = new ReportService(prisma);
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Laporan Sprint 3" } });
    const item = await createItemWithStock("Item Laba", 10, 10000, outlet.id); // HPP 6.000
    const tax = await prisma.tax.create({ data: { business_id: businessId, name: "PB1 Laba", rate: 11 } });
    try {
      const bill = await service.openBill(businessId, cashierId, {
        outlet_id: outlet.id,
        items: [{ item_id: item.id, quantity: 1 }],
      });
      // Bill dibuka "kemarin".
      await prisma.transaction.update({
        where: { id: bill.id },
        data: { created_at: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      });
      await service.closeBill(businessId, cashierId, bill.id, {
        payments: [{ payment_channel_id: qrisChannelId, amount: 11100 }],
      });

      const today = zonedParts(new Date(), "Asia/Jakarta").date;
      const daily = await reports.dailySales(businessId, { outlet_id: outlet.id });
      expect(daily).toHaveLength(1);
      expect(daily[0].sales_date.toISOString().slice(0, 10)).toBe(today);
      expect(daily[0].gross_sales.toNumber()).toBe(11100);
      expect(daily[0].total_taxes.toNumber()).toBe(1100);
      // 11.100 − 1.100 pajak − 6.000 HPP
      expect(daily[0].gross_profit.toNumber()).toBe(4000);

      const top = await reports.topItems(businessId, { outlet_id: outlet.id, from: today, to: today });
      expect(top).toHaveLength(1);
    } finally {
      await prisma.tax.update({ where: { id: tax.id }, data: { is_active: false } });
    }
  });

  // ── Loyalti, booking, dan komisi ────────────────────────────────────

  async function withFeatures(flags: { enable_loyalty?: boolean; enable_commission?: boolean }, run: () => Promise<void>) {
    await prisma.businessSetting.upsert({
      where: { business_id: businessId },
      create: { business_id: businessId, ...flags },
      update: flags,
    });
    const program = { points_per_amount: 10000, point_value: 100, is_active: true };
    await prisma.loyaltyProgram.upsert({
      where: { business_id: businessId },
      create: { business_id: businessId, ...program },
      update: program,
    });
    try {
      await run();
    } finally {
      await prisma.businessSetting.update({
        where: { business_id: businessId },
        data: { enable_loyalty: false, enable_commission: false },
      });
    }
  }

  const customerOf = (id: string) => prisma.customer.findUniqueOrThrow({ where: { id } });

  it("void transaksi yang menukar & mendapat poin: saldo kembali seperti semula", async () => {
    await withFeatures({ enable_loyalty: true }, async () => {
      const customer = await prisma.customer.create({
        data: { business_id: businessId, name: "Pelanggan Void Tukar", loyalty_points: 100 },
      });
      const item = await createItemWithStock("Item Void Tukar", 10, 50000);
      const sale = await service.createTransaction(businessId, cashierId, {
        outlet_id: outletId,
        customer_id: customer.id,
        loyalty_points_to_redeem: 100,
        items: [{ item_id: item.id, quantity: 1 }],
        payments: [{ payment_channel_id: qrisChannelId, amount: 40000 }],
      });
      expect((await customerOf(customer.id)).loyalty_points).toBe(4);

      await service.voidTransaction(businessId, sale.id, "Salah input", actor());

      expect((await customerOf(customer.id)).loyalty_points).toBe(100);
    });
  });

  it("refund bertahap: riwayat poin tukar & poin dapat dicatat terpisah dan proporsional", async () => {
    await withFeatures({ enable_loyalty: true }, async () => {
      const customer = await prisma.customer.create({
        data: { business_id: businessId, name: "Pelanggan Refund Tukar", loyalty_points: 100 },
      });
      const item = await createItemWithStock("Item Refund Tukar", 10, 55000);
      const sale = await service.createTransaction(businessId, cashierId, {
        outlet_id: outletId,
        customer_id: customer.id,
        loyalty_points_to_redeem: 100,
        items: [{ item_id: item.id, quantity: 2 }],
        payments: [{ payment_channel_id: qrisChannelId, amount: 100000 }],
      });
      const line = lineOf(sale, item.id);
      const history: number[][] = [];
      for (const reason of ["Retur 1", "Retur 2"]) {
        const refund = await service.refundTransaction(
          businessId,
          sale.id,
          { lines: refundLines([[line, 1]]), payment_channel_id: qrisChannelId, reason },
          refundActor(),
        );
        const entries = await prisma.loyaltyPointEntry.findMany({ where: { transaction_id: refund.id } });
        history.push(entries.map((e) => e.points).sort((a, b) => a - b));
      }

      expect(history).toEqual([[-5, 50], [-5, 50]]);
      expect((await customerOf(customer.id)).loyalty_points).toBe(100);
    });
  });

  it("checkout booking tanpa pilih pelanggan: statistik & poin pelanggan booking bertambah, void membaliknya", async () => {
    await withFeatures({ enable_loyalty: true }, async () => {
      const customer = await prisma.customer.create({ data: { business_id: businessId, name: "Pelanggan Booking" } });
      const item = await createItemWithStock("Item Booking", 10, 50000);
      const booking = await prisma.booking.create({
        data: {
          business_id: businessId,
          outlet_id: outletId,
          customer_id: customer.id,
          booking_number: `BKG-${randomUUID().slice(0, 8)}`,
          scheduled_at: new Date(),
          status: "confirmed",
          items: { create: [{ item_id: item.id, quantity: 1 }] },
        },
      });
      const sale = await service.createTransaction(businessId, cashierId, {
        ...buildDto(item.id, 1, 50000),
        booking_id: booking.id,
      });
      expect(sale.customer_id).toBe(customer.id);
      const paid = await customerOf(customer.id);
      expect([paid.total_spent.toNumber(), paid.visit_count, paid.loyalty_points]).toEqual([50000, 1, 5]);

      await service.voidTransaction(businessId, sale.id, "Batal", actor());

      const voided = await customerOf(customer.id);
      expect([voided.total_spent.toNumber(), voided.visit_count, voided.loyalty_points]).toEqual([0, 0, 0]);
    });
  });

  async function sellWithCommission(name: string) {
    const item = await createItemWithStock(name, 10, 100000);
    await prisma.item.update({ where: { id: item.id }, data: { commission_type: "percentage", commission_value: 20 } });
    const sale = await service.createTransaction(businessId, cashierId, {
      outlet_id: outletId,
      items: [{ item_id: item.id, quantity: 1, served_by: cashierId }],
      payments: [{ payment_channel_id: paymentChannelId, amount: 100000 }],
    });
    const entries = () =>
      prisma.commissionEntry.findMany({ where: { transaction_item_id: lineOf(sale, item.id) } });
    return { item, sale, entries };
  }

  const sumAmount = (rows: Array<{ amount: Prisma.Decimal }>) => rows.reduce((sum, r) => sum + r.amount.toNumber(), 0);

  it("komisi tetap dibalik saat void walau fitur komisi sudah dimatikan", async () => {
    await withFeatures({ enable_commission: true }, async () => {
      const { sale, entries } = await sellWithCommission("Jasa Komisi Nonaktif");
      expect(sumAmount(await entries())).toBe(20000);
      await prisma.businessSetting.update({ where: { business_id: businessId }, data: { enable_commission: false } });

      await service.voidTransaction(businessId, sale.id, "Salah input", actor());

      expect(sumAmount(await entries())).toBe(0);
    });
  });

  it("void ditolak bila komisi sudah dibayar; stok & status tidak berubah", async () => {
    await withFeatures({ enable_commission: true }, async () => {
      const { item, sale, entries } = await sellWithCommission("Jasa Komisi Dibayar");
      await prisma.commissionEntry.updateMany({
        where: { id: { in: (await entries()).map((e) => e.id) } },
        data: { is_paid: true, paid_at: new Date() },
      });

      await expect(service.voidTransaction(businessId, sale.id, "Terlambat", actor())).rejects.toThrow(/Komisi/);

      expect(await stockOf(item.id)).toBe(9);
      expect(await entries()).toHaveLength(1);
      expect((await prisma.transaction.findUniqueOrThrow({ where: { id: sale.id } })).status).toBe("completed");
    });
  });

  it("tukar poin di bawah minimum ditolak; saldo & stok tidak berubah", async () => {
    await withFeatures({ enable_loyalty: true }, async () => {
      const customer = await prisma.customer.create({
        data: { business_id: businessId, name: "Pelanggan Minimum", loyalty_points: 100 },
      });
      const item = await createItemWithStock("Item Minimum Poin", 10, 50000);

      await expect(
        service.createTransaction(businessId, cashierId, {
          ...buildDto(item.id, 1, 50000),
          customer_id: customer.id,
          loyalty_points_to_redeem: 9,
        }),
      ).rejects.toThrow(/Minimal tukar 10 poin/);

      expect((await customerOf(customer.id)).loyalty_points).toBe(100);
      expect(await stockOf(item.id)).toBe(10);
    });
  });

  it("karyawan dinonaktifkan setelah bill dibuka: bill tetap bisa dibayar & komisinya tercatat; penjualan baru ditolak", async () => {
    await withFeatures({ enable_commission: true }, async () => {
      const staff = await prisma.user.create({
        data: { business_id: businessId, name: "Terapis", email: `staff-${randomUUID()}@integration.test`, password_hash: "unused", role: "cashier" },
      });
      const item = await createItemWithStock("Jasa Terapis", 10, 100000);
      await prisma.item.update({ where: { id: item.id }, data: { commission_type: "percentage", commission_value: 20 } });
      const items = [{ item_id: item.id, quantity: 1, served_by: staff.id }];
      const bill = await service.openBill(businessId, cashierId, { outlet_id: outletId, items });
      await prisma.user.update({ where: { id: staff.id }, data: { is_active: false } });

      await service.closeBill(businessId, cashierId, bill.id, { payments: [{ payment_channel_id: paymentChannelId, amount: 100000 }] });

      const entries = await prisma.commissionEntry.findMany({ where: { business_id: businessId, user_id: staff.id } });
      expect(sumAmount(entries)).toBe(20000);
      await expect(
        service.createTransaction(businessId, cashierId, {
          outlet_id: outletId,
          items,
          payments: [{ payment_channel_id: paymentChannelId, amount: 100000 }],
        }),
      ).rejects.toThrow(/Karyawan/);
    });
  });

  it("ringkasan komisi menjumlahkan seluruh ledger, bukan hanya 500 entri terbaru", async () => {
    await withFeatures({ enable_commission: true }, async () => {
      const staff = await prisma.user.create({
        data: { business_id: businessId, name: "Stylist", email: `staff-${randomUUID()}@integration.test`, password_hash: "unused", role: "cashier" },
      });
      const { sale, item } = await sellWithCommission("Jasa Ledger Panjang");
      await prisma.commissionEntry.createMany({
        data: Array.from({ length: 600 }, (_, i) => ({
          business_id: businessId,
          user_id: staff.id,
          transaction_item_id: lineOf(sale, item.id),
          amount: 1000,
          is_paid: i < 100,
        })),
      });

      const row = (await newCommissionService().summary(businessId, staff.id))[0];

      expect([row.earned, row.paid, row.balance, row.payable].map((v) => v.toNumber())).toEqual([600000, 100000, 600000, 500000]);
    });
  });

  // ── Komisi dibayar, booking, transfer, opname ───────────────────────

  const newCommissionService = () => new CommissionService(prisma, new ExpenseService(prisma, drawer));
  const payCommission = (staffId: string, amount: number, paid_from_drawer?: boolean) =>
    newCommissionService().markPaid(businessId, actor(), { user_id: staffId, amount, outlet_id: outletId, paid_from_drawer });

  async function newStaff(name: string) {
    return prisma.user.create({
      data: { business_id: businessId, name, email: `staff-${randomUUID()}@integration.test`, password_hash: "unused", role: "cashier" },
    });
  }

  async function sellService(name: string, staffId: string, quantity: number) {
    const item = await createItemWithStock(name, 50, 100000);
    await prisma.item.update({ where: { id: item.id }, data: { commission_type: "percentage", commission_value: 20 } });
    const sale = await service.createTransaction(businessId, cashierId, {
      outlet_id: outletId,
      items: [{ item_id: item.id, quantity, served_by: staffId }],
      payments: [{ payment_channel_id: qrisChannelId, amount: 100000 * quantity }],
    });
    return { item, sale, line: lineOf(sale, item.id) };
  }

  const refundOne = (saleId: string, line: string, reason: string) =>
    service.refundTransaction(
      businessId,
      saleId,
      { lines: refundLines([[line, 1]]), payment_channel_id: qrisChannelId, reason },
      refundActor(),
    );

  it("refund bertahap membalik komisi tiap kali; refund seluruhnya menyisakan nol", async () => {
    await withFeatures({ enable_commission: true }, async () => {
      const staff = await newStaff("Barber Refund");
      const { sale, line } = await sellService("Jasa Refund Bertahap", staff.id, 3);
      const balances: number[] = [];
      for (const reason of ["Retur 1", "Retur 2", "Retur 3"]) {
        await refundOne(sale.id, line, reason);
        balances.push(sumAmount(await prisma.commissionEntry.findMany({ where: { user_id: staff.id } })));
      }
      expect(balances).toEqual([40000, 20000, 0]);
    });
  });

  it("refund setelah komisi dibayar menjadi potongan yang dipotong dari pembayaran berikutnya", async () => {
    await withFeatures({ enable_commission: true }, async () => {
      const commissions = newCommissionService();
      const staff = await newStaff("Barber Potongan");
      const summary = async () => (await commissions.summary(businessId, staff.id))[0];
      const first = await sellService("Jasa Dibayar", staff.id, 1);
      await payCommission(staff.id, 20000);
      await refundOne(first.sale.id, first.line, "Komplain");

      expect((await summary()).payable.toNumber()).toBe(-20000);
      await expect(payCommission(staff.id, 20000)).rejects.toThrow(/Potongan/);

      await sellService("Jasa Berikutnya", staff.id, 3);
      await expect(payCommission(staff.id, 60000)).rejects.toThrow(/berubah/);
      const paid = await payCommission(staff.id, 40000);

      expect(paid.amount.toNumber()).toBe(40000);
      const after = await summary();
      expect([after.paid.toNumber(), after.payable.toNumber()]).toEqual([60000, 0]);

      const history = await commissions.payments(businessId, staff.id);
      expect(history.map((p) => [p.amount.toNumber(), p.jobs, p.deductions.toNumber()])).toEqual([
        [40000, 1, 20000],
        [20000, 1, 0],
      ]);
    });
  });

  it("membayar komisi mencatat pengeluaran yang terkunci, tampil di riwayat", async () => {
    await withFeatures({ enable_commission: true }, async () => {
      const expenses = new ExpenseService(prisma, drawer);
      const staff = await newStaff("Barber Pengeluaran");
      await sellService("Jasa Pengeluaran", staff.id, 2);

      const paid = await payCommission(staff.id, 40000);

      const expense = await expenses.getOne(businessId, paid.expense_id);
      expect(expense).toMatchObject({ outlet_id: outletId, is_commission: true, category: { name: "Komisi staf" } });
      expect(expense.amount.toNumber()).toBe(40000);
      await expect(expenses.softDelete(businessId, expense.id, actor())).rejects.toThrow(/komisi/);
      const [payment] = await newCommissionService().payments(businessId, staff.id);
      expect(payment.expense).toMatchObject({ id: expense.id, from_drawer: false });
    });
  });

  it("komisi dibayar dari laci: kas keluar tercatat; tanpa laci terbuka tidak ada yang berubah", async () => {
    await withFeatures({ enable_commission: true }, async () => {
      const staff = await newStaff("Barber Laci");
      await sellService("Jasa Laci", staff.id, 1);
      const open = await prisma.cashDrawerSession.findFirst({ where: { outlet_id: outletId, status: "open" } });
      if (open) await drawer.close(businessId, open.id, cashierId, { closing_balance: 0 });

      await expect(payCommission(staff.id, 20000, true)).rejects.toThrow(/laci/);
      expect(await prisma.commissionEntry.count({ where: { user_id: staff.id, is_paid: true } })).toBe(0);
      expect(await prisma.expense.count({ where: { business_id: businessId, description: { contains: "Barber Laci" } } })).toBe(0);

      await drawer.open(businessId, cashierId, { outlet_id: outletId, opening_balance: 100000 });
      const paid = await payCommission(staff.id, 20000, true);

      const movements = await prisma.cashDrawerMovement.findMany({ where: { expense_id: paid.expense_id } });
      expect(movements.map((m) => [m.flow_type, m.amount.toNumber()])).toEqual([["cash_out", 20000]]);
      const [payment] = await newCommissionService().payments(businessId, staff.id);
      expect(payment.expense?.from_drawer).toBe(true);
    });
  });

  it("batal pembayaran komisi: kembali terutang, pengeluaran terhapus, uang laci kembali, tercatat di audit", async () => {
    await withFeatures({ enable_commission: true }, async () => {
      const commissions = newCommissionService();
      const staff = await newStaff("Barber Salah Bayar");
      await sellService("Jasa Salah Bayar", staff.id, 2);
      if (!(await prisma.cashDrawerSession.findFirst({ where: { outlet_id: outletId, status: "open" } }))) {
        await drawer.open(businessId, cashierId, { outlet_id: outletId, opening_balance: 100000 });
      }
      const paid = await payCommission(staff.id, 40000, true);
      const cancel = { user_id: staff.id, paid_at: paid.paid_at.toISOString(), reason: "Salah orang" };

      const result = await commissions.cancelPayment(businessId, actor(), cancel);

      expect(result.amount.toNumber()).toBe(40000);
      expect(await prisma.commissionEntry.count({ where: { user_id: staff.id, is_paid: true } })).toBe(0);
      expect((await prisma.expense.findUniqueOrThrow({ where: { id: paid.expense_id } })).deleted_at).not.toBeNull();
      const movements = await prisma.cashDrawerMovement.findMany({ where: { expense_id: paid.expense_id }, orderBy: { created_at: "asc" } });
      expect(movements.map((m) => [m.flow_type, m.amount.toNumber()])).toEqual([["cash_out", 40000], ["cash_in", 40000]]);
      expect(await commissions.payments(businessId, staff.id)).toEqual([]);
      const audit = await prisma.auditLog.findFirst({ where: { business_id: businessId, action: "cancel_commission_payment", entity_id: staff.id } });
      expect(audit?.new_value).toEqual({ reason: "Salah orang" });

      await expect(commissions.cancelPayment(businessId, actor(), cancel)).rejects.toThrow(/tidak ditemukan/);
      expect((await payCommission(staff.id, 40000)).amount.toNumber()).toBe(40000);
    });
  });

  it("order ditahan: pengerja yang belum dipilih bisa diisi saat dibayar; pengerja yang sudah ada tidak bisa ditimpa", async () => {
    await withFeatures({ enable_commission: true }, async () => {
      const first = await newStaff("Terapis Belakangan");
      const second = await newStaff("Terapis Awal");
      const item = await createItemWithStock("Jasa Ditahan", 10, 100000);
      await prisma.item.update({ where: { id: item.id }, data: { commission_type: "percentage", commission_value: 10 } });
      const bill = await service.openBill(businessId, cashierId, {
        outlet_id: outletId,
        items: [
          { item_id: item.id, quantity: 1 },
          { item_id: item.id, quantity: 1, served_by: second.id },
        ],
      });
      const [empty, assigned] = [...bill.items].sort((a) => (a.served_by ? 1 : -1));
      const payments = [{ payment_channel_id: qrisChannelId, amount: 200000 }];

      await expect(
        service.closeBill(businessId, cashierId, bill.id, { payments, item_staff: [{ item_id: assigned.id, staff_id: first.id }] }),
      ).rejects.toThrow(/belum punya pengerja/);
      expect((await prisma.transaction.findUniqueOrThrow({ where: { id: bill.id } })).status).toBe("open");

      await service.closeBill(businessId, cashierId, bill.id, { payments, item_staff: [{ item_id: empty.id, staff_id: first.id }] });

      const entries = await prisma.commissionEntry.findMany({ where: { transaction_item_id: { in: [empty.id, assigned.id] } } });
      expect(entries.map((e) => [e.user_id, e.amount.toNumber()]).sort()).toEqual(
        [[first.id, 10000], [second.id, 10000]].sort(),
      );
    });
  });

  it("booking: layanan bisa diganti sebelum dibayar, isi lama tercatat di audit", async () => {
    const bookings = new BookingService(prisma);
    const service1 = await prisma.item.create({ data: { business_id: businessId, name: "Cuci Biasa", item_type: "service", base_price: 30000 } });
    const service2 = await prisma.item.create({ data: { business_id: businessId, name: "Cuci Premium", item_type: "service", base_price: 50000 } });
    const product = await createItemWithStock("Sabun Bukan Jasa", 5);
    const booking = await prisma.booking.create({
      data: {
        business_id: businessId,
        outlet_id: outletId,
        booking_number: `BKG-${randomUUID().slice(0, 8)}`,
        scheduled_at: new Date(),
        items: { create: [{ item_id: service1.id, quantity: 1 }] },
      },
    });

    await expect(bookings.update(businessId, actor(), booking.id, { items: [{ item_id: product.id }] })).rejects.toThrow(/jasa/);
    const updated = await bookings.update(businessId, actor(), booking.id, {
      items: [{ item_id: service2.id, quantity: 2 }, { item_id: service1.id }],
    });

    expect(updated.items.map((line) => [line.item_id, line.quantity.toNumber()]).sort()).toEqual(
      [[service2.id, 2], [service1.id, 1]].sort(),
    );
    const audit = await prisma.auditLog.findFirst({
      where: { business_id: businessId, action: "update_booking", entity_id: booking.id },
      orderBy: { created_at: "desc" },
    });
    expect((audit?.old_value as { items: unknown[] }).items).toEqual([{ item_id: service1.id, variant_id: null, quantity: "1" }]);
  });

  it("booking: daftar & ringkasan memisahkan yang berjalan, terlambat, dan belum dibayar", async () => {
    const bookings = new BookingService(prisma);
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: `Outlet Jadwal ${randomUUID().slice(0, 6)}` } });
    const hour = 60 * 60 * 1000;
    const make = (status: "pending" | "confirmed" | "completed" | "cancelled", offset: number) =>
      prisma.booking.create({
        data: { business_id: businessId, outlet_id: outlet.id, booking_number: `BKG-${randomUUID().slice(0, 8)}`, status, scheduled_at: new Date(Date.now() + offset) },
      });
    const late = await make("confirmed", -2 * hour);
    const upcoming = await make("pending", 2 * hour);
    const unpaid = await make("completed", -26 * hour);
    const cancelled = await make("cancelled", -50 * hour);

    const list = await bookings.list(businessId, outlet.id);
    expect(list.map((b) => b.id)).toEqual([cancelled.id, unpaid.id, late.id, upcoming.id]);
    const filtered = await bookings.list(businessId, outlet.id, new Date(Date.now()).toISOString());
    expect(filtered.map((b) => b.id)).toEqual([upcoming.id]);

    const summary = await bookings.summary(
      businessId,
      outlet.id,
      new Date(Date.now() - 3 * hour).toISOString(),
      new Date(Date.now() + 3 * hour).toISOString(),
    );
    expect(summary).toEqual({ today: 2, pending: 1, late: 1, unpaid: 1 });
  });

  it("booking: dibayar lewat dua baris karyawan, tidak bisa dibayar dua kali, bisa dibayar lagi setelah void", async () => {
    const item = await createItemWithStock("Jasa Booking Ulang", 10, 50000);
    const booking = await prisma.booking.create({
      data: {
        business_id: businessId,
        outlet_id: outletId,
        booking_number: `BKG-${randomUUID().slice(0, 8)}`,
        scheduled_at: new Date(),
        status: "confirmed",
        items: { create: [{ item_id: item.id, quantity: 2 }] },
      },
    });
    const second = await newStaff("Terapis Kedua");
    const dto = {
      outlet_id: outletId,
      booking_id: booking.id,
      items: [
        { item_id: item.id, quantity: 1, served_by: cashierId },
        { item_id: item.id, quantity: 1, served_by: second.id },
      ],
      payments: [{ payment_channel_id: qrisChannelId, amount: 100000 }],
    };
    const state = () => prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });

    const sale = await service.createTransaction(businessId, cashierId, dto);
    expect((await state()).transaction_id).toBe(sale.id);
    await expect(service.createTransaction(businessId, cashierId, dto)).rejects.toThrow(/sudah dibayar/);

    await service.voidTransaction(businessId, sale.id, "Salah metode bayar", actor());
    expect([(await state()).status, (await state()).transaction_id]).toEqual(["confirmed", null]);

    const again = await service.createTransaction(businessId, cashierId, dto);
    expect((await state()).transaction_id).toBe(again.id);
  });

  it("transfer stok membawa HPP ke outlet tujuan; pengiriman yang dibatalkan kembali ke asal", async () => {
    const transfers = new StockTransferService(prisma);
    const target = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Tujuan" } });
    const item = await createItemWithStock("Item Transfer", 10, 10000); // HPP katalog 6.000
    await prisma.inventory.create({ data: { outlet_id: target.id, item_id: item.id, quantity_on_hand: 4, avg_cost: 9000 } });
    const rowAt = (id: string) => prisma.inventory.findFirstOrThrow({ where: { outlet_id: id, item_id: item.id } });
    const make = () =>
      transfers.create(businessId, actor(), {
        from_outlet_id: outletId,
        to_outlet_id: target.id,
        items: [{ item_id: item.id, quantity: 2 }],
      });

    const first = await make();
    await transfers.send(businessId, first.id, actor());
    await transfers.receive(businessId, first.id, actor());
    const received = await rowAt(target.id);
    // (4 × 9.000 + 2 × 6.000) / 6 = 8.000
    expect([received.quantity_on_hand.toNumber(), received.avg_cost.toNumber()]).toEqual([6, 8000]);

    const second = await make();
    await transfers.send(businessId, second.id, actor());
    expect(await stockOf(item.id)).toBe(6);
    await transfers.cancel(businessId, second.id, actor());

    expect(await stockOf(item.id)).toBe(8);
    expect((await rowAt(target.id)).quantity_on_hand.toNumber()).toBe(6);
    await expect(transfers.receive(businessId, second.id, actor())).rejects.toThrow(ConflictException);
  });

  it("opname di toko yang tetap berjualan: hanya selisih hitungan yang diterapkan", async () => {
    const opnames = new StockOpnameService(prisma);
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Opname" } });
    const item = await createItemWithStock("Item Opname", 10, 10000, outlet.id);
    const sell = () =>
      service.createTransaction(businessId, cashierId, { ...buildDto(item.id, 1, 10000), outlet_id: outlet.id });
    const opname = await opnames.create(businessId, actor(), { outlet_id: outlet.id });

    await sell(); // terjual sebelum dihitung → sistem 9
    await opnames.updateCounts(businessId, actor(), opname.id, { items: [{ id: opname.items[0].id, counted_qty: 8 }] });
    await sell(); // terjual sesudah dihitung → sistem 8
    await opnames.complete(businessId, actor(), opname.id);

    // Selisih saat dihitung −1 → 8 − 1 = 7
    expect(await stockOf(item.id, outlet.id)).toBe(7);
  });

  it("HPP penjualan memakai HPP rata-rata outlet setelah penerimaan PO; stok lama dinilai HPP katalog", async () => {
    const procurement = new ProcurementService(prisma, drawer);
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet HPP" } });
    const item = await createItemWithStock("Item HPP", 10, 30000, outlet.id); // HPP katalog 6.000
    const sell = () =>
      service.createTransaction(businessId, cashierId, { ...buildDto(item.id, 1, 30000), outlet_id: outlet.id });
    expect((await sell()).total_cost.toNumber()).toBe(6000);

    const order = await procurement.createPurchaseOrder(businessId, actor(), {
      outlet_id: outlet.id,
      items: [{ item_id: item.id, quantity_ordered: 9, unit_cost: 18000 }],
    });
    await procurement.orderPurchaseOrder(businessId, actor(), order.id);
    await procurement.receivePurchaseOrder(businessId, actor(), order.id, {
      items: [{ id: order.items[0].id, quantity: 9 }],
    });

    // (9 × 6.000 + 9 × 18.000) / 18 = 12.000
    const sale = await sell();
    expect([sale.total_cost.toNumber(), sale.items[0].unit_cost_snapshot.toNumber()]).toEqual([12000, 12000]);
  });

  it("PO: ubah draf, harga nota beda, tutup dengan sisa, bayar dari laci lalu batal", async () => {
    const procurement = new ProcurementService(prisma, drawer);
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet PO Bayar" } });
    const a = await createItemWithStock("Item PO A", 0, 10000, outlet.id);
    const b = await createItemWithStock("Item PO B", 0, 10000, outlet.id);
    const supplier = await prisma.supplier.create({ data: { business_id: businessId, name: "Supplier Uji" } });

    const draft = await procurement.createPurchaseOrder(businessId, actor(), {
      outlet_id: outlet.id,
      items: [{ item_id: a.id, quantity_ordered: 10, unit_cost: 5000 }],
    });
    // Draf diubah: supplier, catatan, barang diganti dua baris.
    const edited = await procurement.updatePurchaseOrder(businessId, actor(), draft.id, {
      supplier_id: supplier.id,
      notes: "Kirim pagi",
      items: [
        { item_id: a.id, quantity_ordered: 10, unit_cost: 5000 },
        { item_id: b.id, quantity_ordered: 4, unit_cost: 2500 },
      ],
    });
    expect([edited.total_amount.toNumber(), edited.items.length, edited.supplier?.id, edited.notes]).toEqual([60000, 2, supplier.id, "Kirim pagi"]);
    await expect(procurement.payPurchaseOrder(businessId, actor(), draft.id, { amount: 1000, method: "cash" })).rejects.toThrow(/dipesan/);

    const ordered = await procurement.orderPurchaseOrder(businessId, actor(), draft.id);
    expect(ordered.ordered_at).toBeInstanceOf(Date);
    await expect(procurement.updatePurchaseOrder(businessId, actor(), draft.id, { notes: "x" })).rejects.toThrow(ConflictException);

    // A datang 6 dengan harga nota 5.500 → sisa 4 juga 5.500; B belum datang.
    const lineA = ordered.items.find((l) => l.item_id === a.id)!;
    const lineB = ordered.items.find((l) => l.item_id === b.id)!;
    const partial = await procurement.receivePurchaseOrder(businessId, actor(), draft.id, {
      items: [{ id: lineA.id, quantity: 6, unit_cost: 5500 }],
    });
    // 6×5.500 + 4×5.500 + 4×2.500 = 65.000
    expect([partial.status, partial.total_amount.toNumber()]).toEqual(["partially_received", 65000]);
    const inventoryA = await prisma.inventory.findFirstOrThrow({ where: { outlet_id: outlet.id, item_id: a.id } });
    expect(inventoryA.avg_cost.toNumber()).toBe(5500);

    // Sisa tidak datang → tutup: total = yang diterima saja (6×5.500).
    const closed = await procurement.closePurchaseOrder(businessId, actor(), draft.id, { reason: "Supplier kehabisan" });
    expect([closed.status, closed.total_amount.toNumber()]).toEqual(["received", 33000]);
    const detail = await procurement.getPurchaseOrder(businessId, draft.id);
    expect(detail.close_reason).toBe("Supplier kehabisan");
    expect(detail.receipts).toHaveLength(1);
    expect(detail.receipts[0].lines).toEqual([{ purchase_order_item_id: lineA.id, quantity: "6", unit_cost: "5500" }]);
    expect(lineB.id).toBeTruthy();

    // Bayar dari laci → Kas Keluar; lebih dari sisa ditolak; batal → Kas Masuk.
    await expect(
      procurement.payPurchaseOrder(businessId, actor(), draft.id, { amount: 10000, method: "cash", paid_from_drawer: true }),
    ).rejects.toThrow(/laci terbuka/);
    const shift = await drawer.open(businessId, cashierId, { outlet_id: outlet.id, opening_balance: 50000 });
    const paid = await procurement.payPurchaseOrder(businessId, actor(), draft.id, {
      amount: 20000,
      method: "cash",
      paid_from_drawer: true,
    });
    expect(paid.amount_paid.toNumber()).toBe(20000);
    await expect(procurement.payPurchaseOrder(businessId, actor(), draft.id, { amount: 13001, method: "transfer" })).rejects.toThrow(/melebihi/);
    await expect(procurement.payPurchaseOrder(businessId, actor(), draft.id, { amount: 5000, method: "transfer", paid_from_drawer: true })).rejects.toThrow(BadRequestException);
    expect((await drawer.getOne(businessId, shift.id)).summary.cash_out).toBe("20000.00");

    const payment = (await procurement.getPurchaseOrder(businessId, draft.id)).payments[0];
    const after = await procurement.cancelPurchasePayment(businessId, actor(), draft.id, payment.id, { reason: "Salah nominal" });
    expect(after.amount_paid.toNumber()).toBe(0);
    const summary = (await drawer.getOne(businessId, shift.id)).summary;
    expect([summary.cash_in, summary.cash_out]).toEqual(["20000.00", "20000.00"]);
    await expect(procurement.cancelPurchasePayment(businessId, actor(), draft.id, payment.id, { reason: "Lagi" })).rejects.toThrow(NotFoundException);
    const audit = await prisma.auditLog.findMany({ where: { entity_id: draft.id }, select: { action: true } });
    expect(audit.map((r) => r.action)).toEqual(
      expect.arrayContaining(["update_purchase_order", "receive_purchase_order", "close_purchase_order", "pay_purchase_order", "cancel_purchase_payment"]),
    );
  });

  it("PO: daftar selalu memuat yang belum selesai/lunas, ringkasan & harga terakhir dari semua PO", async () => {
    const procurement = new ProcurementService(prisma, drawer);
    const item = await createItemWithStock("Item PO Daftar", 0);
    const supplier = await prisma.supplier.create({ data: { business_id: businessId, name: "Supplier Daftar" } });
    const make = async (cost: number) => {
      const po = await procurement.createPurchaseOrder(businessId, actor(), {
        outlet_id: outletId,
        supplier_id: supplier.id,
        items: [{ item_id: item.id, quantity_ordered: 1, unit_cost: cost }],
      });
      await procurement.orderPurchaseOrder(businessId, actor(), po.id);
      return po;
    };
    const unpaid = await make(1000); // tertua, belum diterima & belum dibayar
    await prisma.purchaseOrder.update({ where: { id: unpaid.id }, data: { created_at: new Date("2020-01-01T00:00:00Z") } });
    const paidOld = await make(2000);
    await procurement.receivePurchaseOrder(businessId, actor(), paidOld.id, { items: [{ id: paidOld.items[0].id, quantity: 1 }] });
    await procurement.payPurchaseOrder(businessId, actor(), paidOld.id, { amount: 2000, method: "transfer" });
    await prisma.purchaseOrder.update({ where: { id: paidOld.id }, data: { created_at: new Date("2020-01-02T00:00:00Z") } });
    const latest = await make(3000);

    const first = await procurement.listPurchaseOrders(businessId, { supplier_id: supplier.id, limit: 1 });
    expect(first.items.map((o) => o.id)).toEqual([latest.id, unpaid.id]);
    expect(first.next_before).toBe(first.items[0].created_at.toISOString());
    const next = await procurement.listPurchaseOrders(businessId, { supplier_id: supplier.id, limit: 1, before: first.next_before! });
    expect(next.items.map((o) => o.id)).toEqual([paidOld.id]);

    const summary = await procurement.summary(businessId);
    const mine = summary.suppliers.find((r) => r.supplier_id === supplier.id)!;
    expect(mine).toMatchObject({ count: 3, open: 2, spent: "6000.00", debt: "4000.00", overdue: 0 });

    const costs = (await procurement.lastCosts(businessId)).filter((r) => r.item_id === item.id);
    expect(costs).toEqual([expect.objectContaining({ supplier_id: supplier.id, unit_cost: "3000.00", po_number: latest.po_number })]);
  });

  it("PO: lampiran foto nota tersimpan privat, bisa dibaca & dihapus (soft delete)", async () => {
    const { mkdtemp } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const previous = process.env.UPLOAD_DIR;
    process.env.UPLOAD_DIR = await mkdtemp(join(tmpdir(), "po-files-"));
    try {
      const procurement = new ProcurementService(prisma, drawer);
      const files = new PurchaseAttachmentService(prisma);
      const item = await createItemWithStock("Item PO Nota", 0);
      const order = await procurement.createPurchaseOrder(businessId, actor(), {
        outlet_id: outletId,
        items: [{ item_id: item.id, quantity_ordered: 1, unit_cost: 1000 }],
      });
      const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
      await expect(files.attach(businessId, order.id, { buffer: Buffer.from("bukan gambar"), size: 12 }, actor())).rejects.toThrow(/JPG, PNG/);
      const saved = await files.attach(businessId, order.id, { buffer: png, size: png.length }, actor());
      expect((await files.read(businessId, order.id, saved.id)).contentType).toBe("image/png");
      await expect(files.read(randomUUID(), order.id, saved.id)).rejects.toThrow(NotFoundException);
      expect((await procurement.getPurchaseOrder(businessId, order.id)).attachments.map((a) => a.id)).toEqual([saved.id]);

      await files.remove(businessId, order.id, saved.id, actor());
      expect((await procurement.getPurchaseOrder(businessId, order.id)).attachments).toEqual([]);
      await expect(files.read(businessId, order.id, saved.id)).rejects.toThrow(NotFoundException);
    } finally {
      process.env.UPLOAD_DIR = previous;
    }
  });

  it("PO: retur ke supplier mengurangi stok & tagihan; uang kembali masuk laci; laporan utang", async () => {
    const procurement = new ProcurementService(prisma, drawer);
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet PO Retur" } });
    const item = await createItemWithStock("Item PO Retur", 0, 10000, outlet.id);
    const supplier = await prisma.supplier.create({ data: { business_id: businessId, name: "Supplier Retur" } });
    const order = await procurement.createPurchaseOrder(businessId, actor(), {
      outlet_id: outlet.id,
      supplier_id: supplier.id,
      due_date: "2020-01-10",
      items: [{ item_id: item.id, quantity_ordered: 10, unit_cost: 5000 }],
    });
    await procurement.orderPurchaseOrder(businessId, actor(), order.id);
    const line = order.items[0];
    // Dua kiriman dengan harga berbeda → nilai retur = rata-rata penerimaan (5.500).
    await procurement.receivePurchaseOrder(businessId, actor(), order.id, { items: [{ id: line.id, quantity: 5 }] });
    await procurement.receivePurchaseOrder(businessId, actor(), order.id, { items: [{ id: line.id, quantity: 5, unit_cost: 6000 }] });
    await expect(
      procurement.receivePurchaseOrder(businessId, actor(), order.id, { items: [{ id: line.id, quantity: 1, unit_cost: 1 }] }, false),
    ).rejects.toThrow(/manajemen/);
    await procurement.payPurchaseOrder(businessId, actor(), order.id, { amount: 55000, method: "transfer" });

    await expect(
      procurement.returnPurchaseOrder(businessId, actor(), order.id, { items: [{ id: line.id, quantity: 11 }], reason: "Rusak" }),
    ).rejects.toThrow(/melebihi/);
    const returned = await procurement.returnPurchaseOrder(businessId, actor(), order.id, { items: [{ id: line.id, quantity: 2 }], reason: "Kemasan rusak" });
    // 5×5.000 + 5×6.000 − 2×5.500 = 44.000
    expect(returned.total_amount.toNumber()).toBe(44000);
    expect(await stockOf(item.id, outlet.id)).toBe(8);
    const detail = await procurement.getPurchaseOrder(businessId, order.id);
    expect(detail.receipts[0]).toMatchObject({ kind: "return", reason: "Kemasan rusak", lines: [{ quantity: "-2", unit_cost: "5500" }] });

    // Lebih bayar 11.000 → uang kembali tunai ke laci.
    await expect(procurement.refundPurchaseOrder(businessId, actor(), order.id, { amount: 11001, method: "cash" })).rejects.toThrow(/Melebihi/);
    const shift = await drawer.open(businessId, cashierId, { outlet_id: outlet.id, opening_balance: 0 });
    const refunded = await procurement.refundPurchaseOrder(businessId, actor(), order.id, { amount: 11000, method: "cash", to_drawer: true });
    expect(refunded.amount_paid.toNumber()).toBe(44000);
    expect((await drawer.getOne(businessId, shift.id)).summary.cash_in).toBe("11000.00");
    const refund = (await procurement.getPurchaseOrder(businessId, order.id)).payments.find((p) => p.amount.isNegative())!;
    const transfer = (await procurement.getPurchaseOrder(businessId, order.id)).payments.find((p) => p.amount.isPositive())!;
    await expect(procurement.cancelPurchasePayment(businessId, actor(), order.id, transfer.id, { reason: "Coba" })).rejects.toThrow(/uang kembali/);
    await procurement.cancelPurchasePayment(businessId, actor(), order.id, refund.id, { reason: "Salah catat" });
    expect((await drawer.getOne(businessId, shift.id)).summary.cash_out).toBe("11000.00");

    // PO pertama kini lebih bayar (bukan utang); PO kedua belum dibayar dan lewat jatuh tempo.
    const second = await procurement.createPurchaseOrder(businessId, actor(), {
      outlet_id: outlet.id,
      supplier_id: supplier.id,
      due_date: "2020-01-10",
      items: [{ item_id: item.id, quantity_ordered: 1, unit_cost: 7000 }],
    });
    await procurement.orderPurchaseOrder(businessId, actor(), second.id);
    // PO pertama tepat lunas (sisa 0) → tidak boleh ikut daftar utang.
    await procurement.refundPurchaseOrder(businessId, actor(), order.id, { amount: 11000, method: "transfer" });
    const report = await procurement.payables(businessId, { outlet_id: outlet.id });
    expect(report.orders.map((o) => o.id)).toEqual([second.id]);
    expect(report.total).toBe("7000.00");
    expect(report.buckets.overdue_60).toBe("7000.00");
    expect(report.suppliers).toEqual([expect.objectContaining({ name: "Supplier Retur", debt: "7000.00", overdue: "7000.00", count: 1 })]);
    expect(report.period).toMatchObject({ paid: "55000.00", refunded: "11000.00" });
    const csv = await procurement.payablesCsv(businessId, { outlet_id: outlet.id });
    expect(csv).toContain(second.po_number);
    expect((await procurement.listIncoming(businessId, outlet.id)).map((o) => o.id)).toEqual([second.id]);
    expect(JSON.stringify(await procurement.listIncoming(businessId, outlet.id))).not.toContain("unit_cost");
  });

  it("Dashboard: angka sama dengan laporan, perhatian, target, dan aktivitas sensitif", async () => {
    const reports = new ReportService(prisma);
    const dashboard = new DashboardService(prisma, reports);
    const attention = new AttentionService(prisma, dashboard, drawer, new InventoryService(prisma));
    const outlet = await prisma.outlet.create({ data: { business_id: businessId, name: "Outlet Dashboard" } });
    const item = await createItemWithStock("Item Dashboard", 3, 20000, outlet.id);
    await createItemWithStock("Item Dashboard Habis", 0, 5000, outlet.id);
    const sell = () => service.createTransaction(businessId, cashierId, { ...buildDto(item.id, 1, 20000), outlet_id: outlet.id });
    await sell();
    const voided = await sell();
    await service.voidTransaction(businessId, voided.id, "Salah input", actor());

    const view = await dashboard.overview(businessId, { outlet_id: outlet.id, period: "today" });
    const report = await reports.profitLoss(businessId, { outlet_id: outlet.id, from: view.range.from, to: view.range.to });
    expect([view.metrics.sales, view.metrics.transaction_count, view.metrics.gross_profit]).toEqual([
      report.gross_sales.toFixed(2),
      report.transaction_count,
      report.gross_profit.toFixed(2),
    ]);
    expect(view.metrics.sales).toBe("20000.00");
    expect(view.hourly).toHaveLength(24);
    expect(view.hourly!.reduce((n, h) => n + Number(h.sales), 0)).toBe(20000);
    expect(view.trend.at(-1)).toMatchObject({ date: view.range.to, sales: "20000.00", count: 1 });
    expect(view.comparisons.map((c) => [c.key, c.sales, c.net_profit])).toEqual([
      ["yesterday", "0.00", null],
      ["last_week", "0.00", null],
    ]);
    expect(view.staff).toEqual([expect.objectContaining({ user_id: cashierId, transaction_count: 1, void_count: 1, void_amount: "20000.00" })]);
    expect(view.top_items[0]).toMatchObject({ item_name: "Item Dashboard" });
    expect(view.targets.daily).toBeNull();

    // Target per outlet; realisasi hanya dari outlet bertarget.
    await dashboard.updateTarget(businessId, actor(), outlet.id, { daily_amount: 50000, monthly_amount: null });
    const all = await dashboard.overview(businessId, { period: "month" });
    expect(all.targets.daily).toEqual({ target: "50000.00", actual: "20000.00", outlet_count: 1 });
    expect(all.targets.monthly).toBeNull();
    expect(all.outlets!.rows.find((r) => r.outlet_id === outlet.id)).toMatchObject({ sales: "20000.00" });
    await expect(dashboard.updateTarget(randomUUID(), actor(), outlet.id, { daily_amount: 1, monthly_amount: null })).rejects.toThrow(NotFoundException);
    await expect(dashboard.overview(randomUUID(), { outlet_id: outlet.id })).rejects.toThrow(NotFoundException);

    const state = await attention.list(businessId, outlet.id);
    expect(state.items.find((i) => i.kind === "stock_out")).toMatchObject({ count: 1, severity: "high" });
    expect(state.items.find((i) => i.kind === "drawer_closed")).toMatchObject({ count: 1 });
    expect(state.drawers).toEqual([expect.objectContaining({ outlet_id: outlet.id, open: null })]);
    expect(state.items[0].severity).toBe("high");

    const activity = await dashboard.activity(businessId);
    const entry = activity.items.find((a) => a.subject?.label === voided.transaction_number)!;
    expect(entry).toMatchObject({ action: "void_transaction", user: { id: cashierId } });
    expect(entry.new_value).toMatchObject({ reason: "Salah input" });
    expect((await dashboard.activity(randomUUID())).items).toEqual([]);
  });

  it("PO yang sudah dibayar tidak bisa dibatalkan", async () => {
    const procurement = new ProcurementService(prisma, drawer);
    const item = await createItemWithStock("Item PO Batal", 0);
    const order = await procurement.createPurchaseOrder(businessId, actor(), {
      outlet_id: outletId,
      items: [{ item_id: item.id, quantity_ordered: 2, unit_cost: 1000 }],
    });
    await procurement.orderPurchaseOrder(businessId, actor(), order.id);
    await procurement.payPurchaseOrder(businessId, actor(), order.id, { amount: 500, method: "transfer" });
    await expect(procurement.cancelPurchaseOrder(businessId, actor(), order.id)).rejects.toThrow(/dibayar/);
  });

  it("booking pada order ditahan: tidak bisa dibayar dua jalur, selesai saat ditutup, lepas saat dibatalkan", async () => {
    const item = await createItemWithStock("Jasa Booking Ditahan", 10, 50000);
    const customer = await prisma.customer.create({ data: { business_id: businessId, name: "Pelanggan Ditahan" } });
    const booking = await prisma.booking.create({
      data: {
        business_id: businessId,
        outlet_id: outletId,
        customer_id: customer.id,
        booking_number: `BKG-${randomUUID().slice(0, 8)}`,
        scheduled_at: new Date(),
        status: "confirmed",
        items: { create: [{ item_id: item.id, quantity: 1 }] },
      },
    });
    const state = async () => {
      const row = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
      return [row.status, row.transaction_id];
    };
    const order = { outlet_id: outletId, booking_id: booking.id, items: [{ item_id: item.id, quantity: 1 }] };
    const pay = { payments: [{ payment_channel_id: qrisChannelId, amount: 50000 }] };

    const bill = await service.openBill(businessId, cashierId, order);
    expect(bill.customer_id).toBe(customer.id);
    expect(await state()).toEqual(["confirmed", null]);
    await expect(service.openBill(businessId, cashierId, order)).rejects.toThrow(/ditahan/);
    await expect(service.createTransaction(businessId, cashierId, { ...order, ...pay })).rejects.toThrow(/ditahan/);

    // Order dibatalkan → booking bisa dipakai lagi.
    await service.voidTransaction(businessId, bill.id, "Batal order", actor());
    const second = await service.openBill(businessId, cashierId, order);

    // Booking dibatalkan saat order masih terbuka → penutupan ditolak.
    await prisma.booking.update({ where: { id: booking.id }, data: { status: "cancelled" } });
    await expect(service.closeBill(businessId, cashierId, second.id, pay)).rejects.toThrow(/Booking harus/);
    await prisma.booking.update({ where: { id: booking.id }, data: { status: "in_progress" } });

    await service.closeBill(businessId, cashierId, second.id, pay);
    expect(await state()).toEqual(["completed", second.id]);
    expect((await customerOf(customer.id)).visit_count).toBe(1);
  });
});
