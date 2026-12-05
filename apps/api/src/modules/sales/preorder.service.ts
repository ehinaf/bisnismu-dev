import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, preorder_stage } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { addDays, nextDate, zonedDayStart, zonedParts } from "../../common/utils/business-time";
import { SalesService, TRANSACTION_INCLUDE } from "./sales.service";
import {
  CreatePreorderDto,
  PreorderDepositDto,
  PreorderNeedsQueryDto,
  PreorderQueryDto,
  UpdatePreorderDto,
} from "./dto/preorder.dto";

// Pesanan tampil paling lama ~2 tahun ke depan/belakang; di luar itu hampir pasti salah ketik tahun.
const MAX_SCHEDULE_DAYS = 730;
const LIST_LIMIT = 300;

interface LockedPreorder {
  id: string;
  status: string;
  outlet_id: string;
  transaction_number: string;
  scheduled_at: Date | null;
  order_type: string;
  delivery_address: string | null;
  customer_id: string | null;
}

/**
 * Pesanan (pre-order) untuk usaha catering, kue, dan sejenisnya: open bill yang
 * punya tanggal antar/ambil (transactions.scheduled_at), menerima DP (payments
 * is_deposit) sebelum selesai, dan baru memotong stok saat dilunasi lewat
 * POST /transactions/:id/close. Batal = POST /transactions/:id/void (DP dikembalikan).
 */
@Injectable()
export class PreorderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: SalesService,
  ) {}

  async list(businessId: string, query: PreorderQueryDto) {
    await this.assertOutlet(this.prisma, businessId, query.outlet_id);
    const timeZone = await this.sales.businessTimeZone(this.prisma, businessId);
    const status = query.status ?? "active";
    const scheduled: Prisma.DateTimeNullableFilter = { not: null };
    if (query.from) scheduled.gte = zonedDayStart(query.from.slice(0, 10), timeZone);
    if (query.to) scheduled.lt = zonedDayStart(nextDate(query.to.slice(0, 10)), timeZone);

    const rows = await this.prisma.transaction.findMany({
      where: {
        business_id: businessId,
        outlet_id: query.outlet_id,
        transaction_type: "sale",
        scheduled_at: scheduled,
        status:
          status === "active"
            ? "open"
            : status === "cancelled"
              ? "void"
              : { in: ["completed", "refunded", "partially_refunded"] },
      },
      select: {
        id: true,
        transaction_number: true,
        status: true,
        preorder_stage: true,
        scheduled_at: true,
        order_type: true,
        delivery_address: true,
        delivery_fee: true,
        subtotal: true,
        total: true,
        notes: true,
        created_at: true,
        completed_at: true,
        void_reason: true,
        customer: { select: { id: true, name: true, phone: true } },
        items: {
          select: {
            id: true,
            item_name_snapshot: true,
            variant_name_snapshot: true,
            quantity: true,
            notes: true,
            modifiers: { select: { modifier_name_snapshot: true } },
            item: { select: { unit: { select: { symbol: true, allow_decimal: true } } } },
          },
        },
        payments: { where: { is_deposit: true }, select: { amount: true } },
      },
      // Yang aktif: paling dekat dulu (urutan kerja dapur). Riwayat: terbaru dulu.
      orderBy: { scheduled_at: status === "active" ? "asc" : "desc" },
      take: LIST_LIMIT,
    });

    return rows.map(({ payments, ...row }) => {
      const depositTotal = payments.reduce((sum, p) => sum.plus(p.amount), new Prisma.Decimal(0));
      return {
        ...row,
        deposit_total: depositTotal,
        amount_due: row.status === "open" ? Prisma.Decimal.max(new Prisma.Decimal(row.total).minus(depositTotal), 0) : new Prisma.Decimal(0),
      };
    });
  }

  async getOne(businessId: string, id: string) {
    const transaction = await this.prisma.transaction.findFirst({
      where: { id, business_id: businessId, scheduled_at: { not: null } },
      include: {
        ...TRANSACTION_INCLUDE,
        discounts: true,
        items: { include: { modifiers: true, item: { select: { unit: { select: { symbol: true, allow_decimal: true } } } } } },
        payments: {
          include: {
            payment_channel: { select: { channel_type: true } },
            receiver: { select: { id: true, name: true } },
          },
          orderBy: { paid_at: "asc" },
        },
        customer: { select: { id: true, name: true, phone: true, address: true, loyalty_points: true } },
        cashier: { select: { id: true, name: true } },
        outlet: { select: { id: true, name: true, address: true, phone: true } },
      },
    });
    if (!transaction) throw new NotFoundException("Pesanan tidak ditemukan");
    const depositTotal = transaction.payments
      .filter((p) => p.is_deposit)
      .reduce((sum, p) => sum.plus(p.amount), new Prisma.Decimal(0));
    return {
      ...transaction,
      deposit_total: depositTotal,
      amount_due:
        transaction.status === "open"
          ? Prisma.Decimal.max(new Prisma.Decimal(transaction.total).minus(depositTotal), 0)
          : new Prisma.Decimal(0),
    };
  }

  async create(businessId: string, userId: string, dto: CreatePreorderDto) {
    await this.assertEnabled(businessId);
    const created = await this.sales.withIdempotency(businessId, dto.outlet_id, dto.client_ref, () =>
      this.prisma.$transaction(
        async (tx) => {
          await this.assertOutlet(tx, businessId, dto.outlet_id);
          const customer = await this.findCustomer(tx, businessId, dto.customer_id);
          const timeZone = await this.sales.businessTimeZone(tx, businessId);
          const scheduledAt = this.parseSchedule(dto.scheduled_at, timeZone);
          const orderType = dto.order_type ?? "delivery";
          const delivery = this.deliveryFields(orderType, dto.delivery_address, dto.delivery_fee);

          const { resolvedItems, subtotal, totalCost } = await this.sales.resolveLineItems(tx, businessId, dto.outlet_id, dto.items);
          const transactionNumber = await this.sales.nextTransactionNumber(tx, businessId, dto.outlet_id, timeZone);
          const transaction = await tx.transaction.create({
            data: {
              business_id: businessId,
              outlet_id: dto.outlet_id,
              cashier_id: userId,
              customer_id: customer.id,
              transaction_number: transactionNumber,
              client_ref: dto.client_ref,
              order_type: orderType,
              status: "open",
              scheduled_at: scheduledAt,
              preorder_stage: "pending",
              subtotal,
              total_cost: totalCost,
              ...delivery,
              notes: dto.notes?.trim() || null,
            },
          });
          await this.sales.insertTransactionItems(tx, transaction.id, resolvedItems);
          const total = await this.reprice(tx, businessId, transaction.id, timeZone);

          if (dto.deposit) {
            await this.addDeposit(tx, businessId, userId, { ...transaction, total }, customer.name, dto.deposit);
          }
          return tx.transaction.findUniqueOrThrow({ where: { id: transaction.id }, include: TRANSACTION_INCLUDE });
        },
        { maxWait: 10_000, timeout: 20_000 },
      ),
    );
    return this.getOne(businessId, created.id);
  }

  async update(businessId: string, id: string, dto: UpdatePreorderDto) {
    await this.prisma.$transaction(
      async (tx) => {
        const locked = await this.lockPreorder(tx, businessId, id);
        const timeZone = await this.sales.businessTimeZone(tx, businessId);
        const data: Prisma.TransactionUncheckedUpdateInput = {};

        if (dto.customer_id && dto.customer_id !== locked.customer_id) {
          data.customer_id = (await this.findCustomer(tx, businessId, dto.customer_id)).id;
        }
        if (dto.scheduled_at) data.scheduled_at = this.parseSchedule(dto.scheduled_at, timeZone);
        if (dto.notes !== undefined) data.notes = dto.notes.trim() || null;

        const orderType = dto.order_type ?? (locked.order_type === "takeaway" ? "takeaway" : "delivery");
        if (dto.order_type !== undefined || dto.delivery_address !== undefined || dto.delivery_fee !== undefined) {
          Object.assign(
            data,
            this.deliveryFields(orderType, dto.delivery_address ?? locked.delivery_address ?? undefined, dto.delivery_fee),
            { order_type: orderType },
          );
          // Ongkir tidak disebut = tetap seperti sebelumnya (kecuali pindah ke ambil sendiri).
          if (dto.delivery_fee === undefined && orderType === "delivery") delete data.delivery_fee;
        }

        if (dto.items) {
          // Pesanan belum memotong stok, jadi isinya cukup diganti lalu dihitung ulang.
          await tx.transactionTax.deleteMany({ where: { transaction_id: id } });
          await tx.transactionItem.deleteMany({ where: { transaction_id: id } });
          const { resolvedItems, subtotal, totalCost } = await this.sales.resolveLineItems(tx, businessId, locked.outlet_id, dto.items);
          await this.sales.insertTransactionItems(tx, id, resolvedItems);
          data.subtotal = subtotal;
          data.total_cost = totalCost;
        }

        await tx.transaction.update({ where: { id }, data });
        const total = await this.reprice(tx, businessId, id, timeZone);
        const deposits = await this.sales.depositTotal(tx, id);
        if (deposits.greaterThan(total)) {
          throw new BadRequestException(
            `Total pesanan (${total.toFixed(2)}) jadi lebih kecil dari DP yang sudah diterima (${deposits.toFixed(2)})`,
          );
        }
      },
      { maxWait: 10_000, timeout: 20_000 },
    );
    return this.getOne(businessId, id);
  }

  async setStage(businessId: string, id: string, stage: preorder_stage) {
    const updated = await this.prisma.transaction.updateMany({
      where: { id, business_id: businessId, status: "open", scheduled_at: { not: null } },
      data: { preorder_stage: stage },
    });
    if (updated.count === 0) throw new NotFoundException("Pesanan aktif tidak ditemukan");
    return this.getOne(businessId, id);
  }

  async receiveDeposit(businessId: string, userId: string, id: string, dto: PreorderDepositDto) {
    await this.prisma.$transaction(
      async (tx) => {
        const locked = await this.lockPreorder(tx, businessId, id);
        const current = await tx.transaction.findUniqueOrThrow({
          where: { id },
          select: { total: true, customer: { select: { name: true } } },
        });
        await this.addDeposit(tx, businessId, userId, { ...locked, total: current.total }, current.customer?.name ?? null, dto);
      },
      { maxWait: 10_000, timeout: 20_000 },
    );
    return this.getOne(businessId, id);
  }

  /**
   * Kebutuhan produksi untuk pesanan aktif yang diantar dalam rentang tanggal:
   * jumlah menu, lalu bahan/barang (resep, komponen paket, bahan modifier)
   * dibandingkan dengan stok outlet sekarang.
   */
  async needs(businessId: string, query: PreorderNeedsQueryDto) {
    await this.assertOutlet(this.prisma, businessId, query.outlet_id);
    const timeZone = await this.sales.businessTimeZone(this.prisma, businessId);
    const from = query.from.slice(0, 10);
    const to = query.to.slice(0, 10);
    if (to < from) throw new BadRequestException("Tanggal akhir sebelum tanggal awal");
    if (addDays(from, 62) < to) throw new BadRequestException("Rentang paling lama 2 bulan");

    const orders = await this.prisma.transaction.findMany({
      where: {
        business_id: businessId,
        outlet_id: query.outlet_id,
        status: "open",
        scheduled_at: { gte: zonedDayStart(from, timeZone), lt: zonedDayStart(nextDate(to), timeZone) },
      },
      select: {
        id: true,
        transaction_number: true,
        scheduled_at: true,
        preorder_stage: true,
        customer: { select: { name: true } },
      },
      orderBy: { scheduled_at: "asc" },
    });

    const lines = orders.length ? await this.sales.billStockLines(this.prisma, orders.map((o) => o.id)) : [];

    // Menu yang harus dibuat (per item + varian).
    const menu = new Map<string, { item_id: string; variant_id: string | null; name: string; quantity: Prisma.Decimal }>();
    const variantNames = new Map<string, string>();
    if (lines.length) {
      const rows = await this.prisma.transactionItem.findMany({
        where: { transaction_id: { in: orders.map((o) => o.id) }, variant_id: { not: null } },
        select: { variant_id: true, variant_name_snapshot: true },
      });
      for (const row of rows) if (row.variant_id && row.variant_name_snapshot) variantNames.set(row.variant_id, row.variant_name_snapshot);
    }
    for (const line of lines) {
      const key = `${line.item_id}:${line.variant_id ?? ""}`;
      const variant = line.variant_id ? variantNames.get(line.variant_id) : null;
      const entry = menu.get(key) ?? {
        item_id: line.item_id,
        variant_id: line.variant_id,
        name: variant ? `${line.item_name_snapshot} — ${variant}` : line.item_name_snapshot,
        quantity: new Prisma.Decimal(0),
      };
      entry.quantity = entry.quantity.plus(line.quantity);
      menu.set(key, entry);
    }

    // Bahan & barang berstok yang akan terpotong saat pesanan diselesaikan.
    const deductions = lines.length ? await this.sales.collectStockDeductions(this.prisma, lines) : [];
    const required = new Map<string, { item_id: string; variant_id: string | null; quantity: Prisma.Decimal }>();
    for (const d of deductions) {
      const key = `${d.item_id}:${d.variant_id ?? ""}`;
      const entry = required.get(key) ?? { item_id: d.item_id, variant_id: d.variant_id, quantity: new Prisma.Decimal(0) };
      entry.quantity = entry.quantity.plus(d.quantity);
      required.set(key, entry);
    }
    const itemIds = [...new Set([...required.values()].map((r) => r.item_id))];
    const [items, inventory] = itemIds.length
      ? await Promise.all([
          this.prisma.item.findMany({
            where: { id: { in: itemIds }, business_id: businessId },
            select: {
              id: true,
              name: true,
              item_type: true,
              cost_price: true,
              unit: { select: { symbol: true, allow_decimal: true } },
              variants: { select: { id: true, name: true, cost_adjustment: true } },
            },
          }),
          this.prisma.inventory.findMany({
            where: { outlet_id: query.outlet_id, item_id: { in: itemIds } },
            select: { id: true, item_id: true, variant_id: true, quantity_on_hand: true, avg_cost: true },
          }),
        ])
      : [[], []];
    const itemById = new Map(items.map((i) => [i.id, i]));
    const materials = [...required.values()].map((r) => {
      const item = itemById.get(r.item_id);
      const variant = r.variant_id ? item?.variants.find((v) => v.id === r.variant_id) : null;
      const stock = inventory.find((s) => s.item_id === r.item_id && s.variant_id === r.variant_id);
      const onHand = new Prisma.Decimal(stock?.quantity_on_hand ?? 0);
      const shortage = Prisma.Decimal.max(r.quantity.minus(onHand), 0);
      const avgCost = new Prisma.Decimal(stock?.avg_cost ?? 0);
      const unitCost = avgCost.greaterThan(0)
        ? avgCost
        : new Prisma.Decimal(item?.cost_price ?? 0).plus(variant?.cost_adjustment ?? 0);
      return {
        item_id: r.item_id,
        variant_id: r.variant_id,
        /** Baris stok outlet — untuk membuat PO kekurangan dari halaman Pembelian. */
        inventory_id: stock?.id ?? null,
        name: item?.name ?? "(item dihapus)",
        variant_name: variant?.name ?? null,
        item_type: item?.item_type ?? null,
        unit: item?.unit ?? null,
        required: r.quantity.toDecimalPlaces(3),
        on_hand: onHand,
        shortage: shortage.toDecimalPlaces(3),
        unit_cost: unitCost,
      };
    });
    materials.sort((a, b) => b.shortage.comparedTo(a.shortage) || a.name.localeCompare(b.name, "id"));

    return {
      from,
      to,
      orders: orders.map((o) => ({ ...o, scheduled_date: zonedParts(o.scheduled_at!, timeZone).date })),
      menu: [...menu.values()].sort((a, b) => a.name.localeCompare(b.name, "id")),
      materials,
    };
  }

  // ───────────────────────────────────────────────────────────────────

  private async assertEnabled(businessId: string) {
    const settings = await this.prisma.businessSetting.findUnique({
      where: { business_id: businessId },
      select: { enable_preorders: true },
    });
    if (!settings?.enable_preorders) throw new BadRequestException("Fitur pesanan belum diaktifkan untuk bisnis ini");
  }

  private async assertOutlet(db: Prisma.TransactionClient, businessId: string, outletId: string) {
    const outlet = await db.outlet.findFirst({ where: { id: outletId, business_id: businessId, deleted_at: null }, select: { id: true } });
    if (!outlet) throw new NotFoundException("Outlet tidak ditemukan");
  }

  private async findCustomer(tx: Prisma.TransactionClient, businessId: string, customerId: string) {
    const customer = await tx.customer.findFirst({
      where: { id: customerId, business_id: businessId, deleted_at: null },
      select: { id: true, name: true },
    });
    if (!customer) throw new NotFoundException("Pelanggan tidak ditemukan");
    return customer;
  }

  private parseSchedule(value: string, timeZone: string): Date {
    const scheduledAt = new Date(value);
    if (Number.isNaN(scheduledAt.getTime())) throw new BadRequestException("Tanggal pesanan tidak valid");
    const today = zonedParts(new Date(), timeZone).date;
    const day = zonedParts(scheduledAt, timeZone).date;
    if (day < addDays(today, -MAX_SCHEDULE_DAYS) || day > addDays(today, MAX_SCHEDULE_DAYS)) {
      throw new BadRequestException("Tanggal pesanan terlalu jauh — periksa tahunnya");
    }
    return scheduledAt;
  }

  /** Diantar wajib beralamat; ambil sendiri tidak punya alamat & ongkir. */
  private deliveryFields(orderType: "delivery" | "takeaway", address: string | undefined, fee: number | undefined) {
    if (orderType === "takeaway") return { delivery_address: null, delivery_fee: new Prisma.Decimal(0) };
    const trimmed = address?.trim();
    if (!trimmed) throw new BadRequestException("Alamat pengantaran wajib diisi untuk pesanan yang diantar");
    return { delivery_address: trimmed, delivery_fee: new Prisma.Decimal(fee ?? 0) };
  }

  /** Kunci baris pesanan aktif (FOR UPDATE) — DP/ubah/pelunasan paralel antre di sini. */
  private async lockPreorder(tx: Prisma.TransactionClient, businessId: string, id: string): Promise<LockedPreorder> {
    const rows = await tx.$queryRaw<LockedPreorder[]>`
      SELECT id, status, outlet_id, transaction_number, scheduled_at, order_type, delivery_address, customer_id
      FROM transactions
      WHERE id = ${id} AND business_id = ${businessId}
      FOR UPDATE
    `;
    const locked = rows[0];
    if (!locked || !locked.scheduled_at) throw new NotFoundException("Pesanan tidak ditemukan");
    if (locked.status !== "open") throw new BadRequestException("Pesanan ini sudah selesai atau dibatalkan");
    return locked;
  }

  /**
   * Hitung ulang total pesanan (diskon otomatis, pajak, ongkir, pembulatan) dari baris
   * tersimpan. Angka final tetap dihitung ulang saat pelunasan (closeBill).
   */
  private async reprice(tx: Prisma.TransactionClient, businessId: string, id: string, timeZone: string): Promise<Prisma.Decimal> {
    const transaction = await tx.transaction.findUniqueOrThrow({ where: { id }, select: { subtotal: true, delivery_fee: true } });
    const settings = await tx.businessSetting.findFirst({ where: { business_id: businessId }, select: { rounding: true } });
    const pricing = await this.sales.priceCheckout(tx, businessId, {
      subtotal: new Prisma.Decimal(transaction.subtotal),
      lines: await this.sales.billDiscountLines(tx, id),
      customerId: null,
      deliveryFee: transaction.delivery_fee,
      rounding: settings?.rounding ?? "none",
      timeZone,
      lockVoucher: false,
    });
    await tx.transactionTax.deleteMany({ where: { transaction_id: id } });
    await this.sales.insertTransactionTaxes(tx, id, pricing.taxRows);
    await tx.transaction.update({
      where: { id },
      data: {
        discount_total: pricing.discountTotal,
        tax_total: pricing.taxTotal,
        service_charge_total: pricing.serviceChargeTotal,
        rounding_adjustment: pricing.rounding_adjustment,
        total: pricing.total,
      },
    });
    return pricing.total;
  }

  /**
   * Terima DP: baris payment is_deposit (kanal & biaya MDR tersimpan seperti pembayaran
   * biasa). DP tunai masuk laci yang sedang buka sebagai Kas Masuk bertaut ke payment-nya;
   * tanpa laci terbuka tetap tercatat (sama seperti penjualan tanpa laci).
   */
  private async addDeposit(
    tx: Prisma.TransactionClient,
    businessId: string,
    userId: string,
    transaction: { id: string; outlet_id: string; transaction_number: string; total: Prisma.Decimal | string },
    customerName: string | null,
    dto: PreorderDepositDto,
  ) {
    const channel = await tx.paymentChannel.findFirst({
      where: { id: dto.payment_channel_id, business_id: businessId, is_active: true },
    });
    if (!channel) throw new NotFoundException("Metode pembayaran tidak ditemukan");

    const amount = new Prisma.Decimal(dto.amount);
    const paidSoFar = await this.sales.depositTotal(tx, transaction.id);
    const remaining = new Prisma.Decimal(transaction.total).minus(paidSoFar);
    if (amount.greaterThan(remaining)) {
      throw new BadRequestException(`DP melebihi sisa tagihan pesanan (${Prisma.Decimal.max(remaining, 0).toFixed(2)})`);
    }

    const payment = await tx.payment.create({
      data: {
        transaction_id: transaction.id,
        payment_channel_id: channel.id,
        channel_name_snapshot: channel.name,
        amount,
        fee_amount: amount.times(channel.fee_percentage).dividedBy(100).plus(channel.fee_fixed),
        reference_number: dto.reference_number?.trim() || null,
        is_deposit: true,
        received_by: userId,
      },
    });
    if (channel.channel_type === "cash") {
      const sessionId = await this.sales.lockOpenDrawerSession(tx, transaction.outlet_id);
      if (sessionId) {
        await tx.cashDrawerMovement.create({
          data: {
            cash_drawer_session_id: sessionId,
            flow_type: "cash_in",
            amount,
            reason: `DP pesanan ${transaction.transaction_number}${customerName ? ` — ${customerName}` : ""}`.slice(0, 150),
            created_by: userId,
            payment_id: payment.id,
          },
        });
      }
    }
    await tx.transaction.update({ where: { id: transaction.id }, data: { amount_paid: paidSoFar.plus(amount) } });
  }
}
