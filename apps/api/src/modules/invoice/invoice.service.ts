import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { dateOnly, resolveTimeZone, zonedParts } from "../../common/utils/business-time";
import { CustomerService } from "../customer/customer.service";
import {
  CancelInvoiceDto,
  CreateInvoiceDto,
  EligibleTransactionsQueryDto,
  InvoicePaymentDto,
  InvoiceQueryDto,
  InvoiceTransactionInputDto,
  UpdateInvoiceDto,
} from "./dto/invoice.dto";

const ZERO = new Prisma.Decimal(0);
const OPEN_RECEIVABLE = ["outstanding", "partially_paid"] as const;

/** Status faktur untuk tampilan — dihitung dari sisa kasbon transaksinya. */
export type InvoiceStatus = "unpaid" | "partial" | "paid" | "cancelled";

const SECTION_TRANSACTION_SELECT = {
  id: true,
  transaction_number: true,
  status: true,
  order_type: true,
  created_at: true,
  completed_at: true,
  subtotal: true,
  discount_total: true,
  tax_total: true,
  service_charge_total: true,
  rounding_adjustment: true,
  delivery_fee: true,
  total: true,
  notes: true,
  // Tanpa orderBy = urutan input kasir, sama dengan struk (id UUID acak, bukan urutan).
  items: {
    select: {
      id: true,
      item_name_snapshot: true,
      variant_name_snapshot: true,
      quantity: true,
      unit_price: true,
      line_discount: true,
      subtotal: true,
      notes: true,
      modifiers: { select: { modifier_name_snapshot: true, price_adjustment_snapshot: true } },
      item: { select: { unit: { select: { symbol: true } } } },
    },
  },
  taxes: { select: { tax_name_snapshot: true, rate_snapshot: true, amount: true } },
  customer_receivables: { select: { amount: true, amount_paid: true, status: true, due_date: true } },
} satisfies Prisma.TransactionSelect;

const INVOICE_INCLUDE = {
  customer: { select: { id: true, name: true, phone: true, email: true, address: true } },
  outlet: { select: { id: true, name: true, address: true, phone: true } },
  creator: { select: { id: true, name: true } },
  canceller: { select: { id: true, name: true } },
  transactions: {
    orderBy: { sort_order: "asc" },
    include: { transaction: { select: SECTION_TRANSACTION_SELECT } },
  },
} satisfies Prisma.InvoiceInclude;

type InvoiceWithSections = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;

type Receivable = { amount: Prisma.Decimal; amount_paid: Prisma.Decimal; status: string };

/** Sisa kasbon yang belum dibayar (piutang terbuka saja; written_off dianggap tutup). */
export function outstandingOf(receivables: Receivable[]): Prisma.Decimal {
  return receivables
    .filter((r) => (OPEN_RECEIVABLE as readonly string[]).includes(r.status))
    .reduce((sum, r) => sum.plus(new Prisma.Decimal(r.amount).minus(r.amount_paid)), ZERO);
}

export function invoiceStatus(cancelled: boolean, total: Prisma.Decimal, due: Prisma.Decimal): InvoiceStatus {
  if (cancelled) return "cancelled";
  if (due.lessThanOrEqualTo(0)) return "paid";
  return due.greaterThanOrEqualTo(total) ? "unpaid" : "partial";
}

const money = (value: Prisma.Decimal) => value.toFixed(2);
const dateString = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);

@Injectable()
export class InvoiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customers: CustomerService,
  ) {}

  // =====================================================================
  // DAFTAR
  // =====================================================================

  async list(businessId: string, query: InvoiceQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.page_size ?? 30;
    const today = dateOnly(await this.today(businessId));

    const filters: Prisma.Sql[] = [Prisma.sql`i.business_id = ${businessId}::uuid`];
    if (query.customer_id) filters.push(Prisma.sql`i.customer_id = ${query.customer_id}::uuid`);
    if (query.search) {
      const like = `%${query.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      filters.push(Prisma.sql`(i.invoice_number ILIKE ${like} OR i.bill_to_name ILIKE ${like})`);
    }
    const where = Prisma.join(filters, " AND ");

    const statusFilter: Record<NonNullable<InvoiceQueryDto["status"]>, Prisma.Sql> = {
      unpaid: Prisma.sql`cancelled_at IS NULL AND amount_due > 0`,
      overdue: Prisma.sql`cancelled_at IS NULL AND amount_due > 0 AND due_date < ${today}`,
      paid: Prisma.sql`cancelled_at IS NULL AND amount_due <= 0`,
      cancelled: Prisma.sql`cancelled_at IS NOT NULL`,
    };
    const status = query.status ? statusFilter[query.status] : Prisma.sql`TRUE`;

    // Total & sisa tagihan per faktur dihitung dari transaksi dan kasbonnya.
    const aggregate = Prisma.sql`
      SELECT i.id, i.invoice_number, i.bill_to_name, i.customer_id, i.issue_date, i.due_date,
             i.cancelled_at, i.created_at,
             COUNT(it.id)::int AS transaction_count,
             COALESCE(SUM(t.total), 0) AS total,
             COALESCE(SUM(d.due), 0) AS amount_due
      FROM invoices i
      LEFT JOIN invoice_transactions it ON it.invoice_id = i.id
      LEFT JOIN transactions t ON t.id = it.transaction_id
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(cr.amount - cr.amount_paid), 0) AS due
        FROM customer_receivables cr
        WHERE cr.transaction_id = t.id AND cr.status IN ('outstanding', 'partially_paid')
      ) d ON TRUE
      WHERE ${where}
      GROUP BY i.id
    `;

    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string;
        invoice_number: string;
        bill_to_name: string;
        customer_id: string | null;
        issue_date: Date;
        due_date: Date | null;
        cancelled_at: Date | null;
        created_at: Date;
        transaction_count: number;
        total: Prisma.Decimal | string;
        amount_due: Prisma.Decimal | string;
      }>
    >`
      WITH agg AS (${aggregate})
      SELECT * FROM agg WHERE ${status}
      ORDER BY issue_date DESC, created_at DESC
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
    `;
    const [counts] = await this.prisma.$queryRaw<
      Array<{ all_count: number; unpaid: number; overdue: number; paid: number; cancelled: number; filtered: number }>
    >`
      WITH agg AS (${aggregate})
      SELECT COUNT(*)::int AS all_count,
             COUNT(*) FILTER (WHERE ${statusFilter.unpaid})::int AS unpaid,
             COUNT(*) FILTER (WHERE ${statusFilter.overdue})::int AS overdue,
             COUNT(*) FILTER (WHERE ${statusFilter.paid})::int AS paid,
             COUNT(*) FILTER (WHERE ${statusFilter.cancelled})::int AS cancelled,
             COUNT(*) FILTER (WHERE ${status})::int AS filtered
      FROM agg
    `;

    return {
      rows: rows.map((row) => {
        const total = new Prisma.Decimal(row.total);
        const due = Prisma.Decimal.max(new Prisma.Decimal(row.amount_due), ZERO);
        const state = invoiceStatus(!!row.cancelled_at, total, due);
        return {
          id: row.id,
          invoice_number: row.invoice_number,
          bill_to_name: row.bill_to_name,
          customer_id: row.customer_id,
          issue_date: dateString(row.issue_date),
          due_date: dateString(row.due_date),
          cancelled_at: row.cancelled_at,
          transaction_count: row.transaction_count,
          total: money(total),
          amount_due: money(state === "cancelled" ? ZERO : due),
          status: state,
          is_overdue: state !== "cancelled" && state !== "paid" && !!row.due_date && row.due_date < today,
        };
      }),
      total: counts?.filtered ?? 0,
      page,
      page_size: pageSize,
      counts: {
        all: counts?.all_count ?? 0,
        unpaid: counts?.unpaid ?? 0,
        overdue: counts?.overdue ?? 0,
        paid: counts?.paid ?? 0,
        cancelled: counts?.cancelled ?? 0,
      },
    };
  }

  /**
   * Transaksi yang bisa dimasukkan ke faktur: penjualan selesai yang belum ada
   * di faktur lain yang masih berlaku. Terbaru dulu, maksimal 100.
   */
  async eligibleTransactions(businessId: string, query: EligibleTransactionsQueryDto) {
    const search = query.search?.trim();
    const transactions = await this.prisma.transaction.findMany({
      where: {
        business_id: businessId,
        transaction_type: "sale",
        status: "completed",
        ...(query.customer_id ? { customer_id: query.customer_id } : {}),
        ...(query.ids ? { id: { in: query.ids } } : {}),
        invoice_links: {
          none: { invoice: { cancelled_at: null, ...(query.invoice_id ? { id: { not: query.invoice_id } } : {}) } },
        },
        ...(search
          ? {
              OR: [
                { transaction_number: { contains: search, mode: "insensitive" } },
                { notes: { contains: search, mode: "insensitive" } },
                { items: { some: { item_name_snapshot: { contains: search, mode: "insensitive" } } } },
              ],
            }
          : {}),
      },
      orderBy: [{ completed_at: "desc" }, { created_at: "desc" }],
      take: 100,
      select: {
        id: true,
        transaction_number: true,
        created_at: true,
        completed_at: true,
        total: true,
        notes: true,
        customer: { select: { id: true, name: true, address: true } },
        outlet: { select: { id: true, name: true } },
        items: { select: { item_name_snapshot: true, quantity: true } },
        customer_receivables: { select: { amount: true, amount_paid: true, status: true } },
      },
    });
    return transactions.map(({ customer_receivables, items, ...t }) => ({
      ...t,
      item_count: items.length,
      item_names: items.slice(0, 4).map((i) => i.item_name_snapshot),
      amount_due: money(outstandingOf(customer_receivables)),
    }));
  }

  // =====================================================================
  // DETAIL
  // =====================================================================

  async getOne(businessId: string, id: string) {
    const invoice = await this.prisma.invoice.findFirst({ where: { id, business_id: businessId }, include: INVOICE_INCLUDE });
    if (!invoice) throw new NotFoundException("Faktur tidak ditemukan");
    return this.present(invoice, await this.today(businessId));
  }

  private present(invoice: InvoiceWithSections, today: string) {
    const cancelled = !!invoice.cancelled_at;
    const totals = {
      subtotal: ZERO,
      discount_total: ZERO,
      tax_total: ZERO,
      service_charge_total: ZERO,
      delivery_fee: ZERO,
      rounding_adjustment: ZERO,
      total: ZERO,
      amount_due: ZERO,
    };
    const sections = invoice.transactions.map(({ transaction: { customer_receivables, ...t }, ...link }) => {
      const due = outstandingOf(customer_receivables);
      totals.subtotal = totals.subtotal.plus(t.subtotal);
      totals.discount_total = totals.discount_total.plus(t.discount_total);
      totals.tax_total = totals.tax_total.plus(t.tax_total);
      totals.service_charge_total = totals.service_charge_total.plus(t.service_charge_total);
      totals.delivery_fee = totals.delivery_fee.plus(t.delivery_fee);
      totals.rounding_adjustment = totals.rounding_adjustment.plus(t.rounding_adjustment);
      totals.total = totals.total.plus(t.total);
      totals.amount_due = totals.amount_due.plus(due);
      return {
        id: link.id,
        label: link.label,
        sort_order: link.sort_order,
        transaction: t,
        amount_paid: money(new Prisma.Decimal(t.total).minus(due)),
        amount_due: money(due),
      };
    });
    const status = invoiceStatus(cancelled, totals.total, totals.amount_due);
    const { transactions: _links, ...header } = invoice;
    return {
      ...header,
      issue_date: dateString(invoice.issue_date),
      due_date: dateString(invoice.due_date),
      status,
      is_overdue: (status === "unpaid" || status === "partial") && !!invoice.due_date && dateString(invoice.due_date)! < today,
      sections,
      totals: {
        subtotal: money(totals.subtotal),
        discount_total: money(totals.discount_total),
        tax_total: money(totals.tax_total),
        service_charge_total: money(totals.service_charge_total),
        delivery_fee: money(totals.delivery_fee),
        rounding_adjustment: money(totals.rounding_adjustment),
        total: money(totals.total),
        amount_paid: money(totals.total.minus(totals.amount_due)),
        amount_due: money(totals.amount_due),
      },
    };
  }

  // =====================================================================
  // BUAT / UBAH / BATAL
  // =====================================================================

  async create(businessId: string, userId: string, dto: CreateInvoiceDto) {
    const today = await this.today(businessId);
    const issueDate = dto.issue_date ?? today;
    this.assertDates(issueDate, dto.due_date ?? null);

    const id = await this.prisma.$transaction(async (tx) => {
      const resolved = await this.resolveTransactions(tx, businessId, dto.transactions, null);
      const customerId = await this.resolveCustomer(tx, businessId, dto.customer_id ?? null, resolved.customerId);
      const invoiceNumber = await this.nextInvoiceNumber(tx, businessId, today);
      const invoice = await tx.invoice.create({
        data: {
          business_id: businessId,
          outlet_id: resolved.outletId,
          customer_id: customerId,
          invoice_number: invoiceNumber,
          bill_to_name: dto.bill_to_name,
          bill_to_address: dto.bill_to_address ?? null,
          issue_date: dateOnly(issueDate),
          due_date: dto.due_date ? dateOnly(dto.due_date) : null,
          notes: dto.notes ?? null,
          created_by: userId,
          transactions: { create: this.linkRows(dto.transactions) },
        },
      });
      return invoice.id;
    });
    return this.getOne(businessId, id);
  }

  async update(businessId: string, id: string, dto: UpdateInvoiceDto) {
    await this.prisma.$transaction(async (tx) => {
      const invoice = await this.lockInvoice(tx, businessId, id);
      if (invoice.cancelled_at) throw new BadRequestException("Faktur yang sudah dibatalkan tidak bisa diubah");

      const issueDate = dto.issue_date ?? dateString(invoice.issue_date)!;
      const dueDate = dto.due_date === undefined ? dateString(invoice.due_date) : dto.due_date;
      this.assertDates(issueDate, dueDate);

      let outletId = invoice.outlet_id;
      let txCustomerId: string | null;
      if (dto.transactions) {
        const resolved = await this.resolveTransactions(tx, businessId, dto.transactions, id);
        outletId = resolved.outletId;
        txCustomerId = resolved.customerId;
      } else {
        txCustomerId = await this.linkedCustomer(tx, id);
      }
      const requestedCustomer = dto.customer_id === undefined ? invoice.customer_id : dto.customer_id;
      const customerId = await this.resolveCustomer(tx, businessId, requestedCustomer, txCustomerId);

      if (dto.transactions) {
        // Daftar bagian diganti utuh (baris penghubung, bukan data transaksi).
        await tx.invoiceTransaction.deleteMany({ where: { invoice_id: id } });
        await tx.invoiceTransaction.createMany({
          data: this.linkRows(dto.transactions).map((row) => ({ ...row, invoice_id: id })),
        });
      }
      await tx.invoice.update({
        where: { id },
        data: {
          outlet_id: outletId,
          customer_id: customerId,
          ...(dto.bill_to_name !== undefined ? { bill_to_name: dto.bill_to_name } : {}),
          ...(dto.bill_to_address !== undefined ? { bill_to_address: dto.bill_to_address } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          issue_date: dateOnly(issueDate),
          due_date: dueDate ? dateOnly(dueDate) : null,
        },
      });
    });
    return this.getOne(businessId, id);
  }

  /** Batalkan faktur — transaksinya bebas dimasukkan ke faktur lain, bisa di-void/refund lagi. */
  async cancel(businessId: string, id: string, actor: AuditActor, dto: CancelInvoiceDto) {
    await this.prisma.$transaction(async (tx) => {
      const invoice = await this.lockInvoice(tx, businessId, id);
      if (invoice.cancelled_at) throw new BadRequestException("Faktur ini sudah dibatalkan");
      await tx.invoice.update({
        where: { id },
        data: { cancelled_at: new Date(), cancelled_by: actor.userId, cancel_reason: dto.reason },
      });
      const links = await tx.invoiceTransaction.findMany({
        where: { invoice_id: id },
        select: { transaction: { select: { transaction_number: true } } },
      });
      await writeAuditLog(tx, {
        businessId,
        userId: actor.userId,
        action: AUDIT_ACTIONS.CANCEL_INVOICE,
        entityType: "invoice",
        entityId: id,
        oldValue: {
          invoice_number: invoice.invoice_number,
          bill_to_name: invoice.bill_to_name,
          transactions: links.map((l) => l.transaction.transaction_number),
        },
        newValue: { reason: dto.reason },
        ip: actor.ip,
      });
    });
    return this.getOne(businessId, id);
  }

  // =====================================================================
  // PEMBAYARAN — satu transfer dari instansi dibagi ke kasbon tiap transaksi
  // sesuai urutan bagian di faktur (yang di atas lunas lebih dulu).
  // =====================================================================

  async receivePayment(businessId: string, id: string, userId: string, dto: InvoicePaymentDto) {
    if (dto.paid_to_drawer && (dto.payment_method ?? "cash") !== "cash") {
      throw new BadRequestException("Hanya pembayaran tunai yang bisa masuk laci");
    }
    if (dto.paid_to_drawer && !dto.outlet_id) throw new BadRequestException("Pilih outlet yang menerima uangnya");

    await this.prisma.$transaction(async (tx) => {
      const invoice = await this.lockInvoice(tx, businessId, id);
      if (invoice.cancelled_at) throw new BadRequestException("Faktur ini sudah dibatalkan");

      const links = await tx.invoiceTransaction.findMany({
        where: { invoice_id: id },
        orderBy: { sort_order: "asc" },
        select: { transaction_id: true },
      });
      const order = new Map(links.map((l, index) => [l.transaction_id, index]));
      const receivables = await tx.customerReceivable.findMany({
        where: {
          business_id: businessId,
          transaction_id: { in: links.map((l) => l.transaction_id) },
          status: { in: [...OPEN_RECEIVABLE] },
        },
        select: { id: true, customer_id: true, transaction_id: true, amount: true, amount_paid: true, created_at: true },
      });
      receivables.sort(
        (a, b) => order.get(a.transaction_id!)! - order.get(b.transaction_id!)! || a.created_at.getTime() - b.created_at.getTime(),
      );

      const due = receivables.reduce((sum, r) => sum.plus(new Prisma.Decimal(r.amount).minus(r.amount_paid)), ZERO);
      if (due.lessThanOrEqualTo(0)) throw new BadRequestException("Faktur ini sudah lunas");
      let remaining = new Prisma.Decimal(dto.amount);
      if (remaining.greaterThan(due)) {
        throw new BadRequestException(`Jumlah pembayaran (${remaining.toFixed(2)}) melebihi sisa tagihan (${due.toFixed(2)})`);
      }

      const names = new Map<string, string | null>();
      for (const receivable of receivables) {
        if (remaining.lessThanOrEqualTo(0)) break;
        const open = new Prisma.Decimal(receivable.amount).minus(receivable.amount_paid);
        const amount = Prisma.Decimal.min(open, remaining);
        if (!names.has(receivable.customer_id)) {
          const customer = await tx.customer.findFirst({ where: { id: receivable.customer_id, business_id: businessId }, select: { name: true } });
          names.set(receivable.customer_id, customer?.name ?? null);
        }
        await this.customers.applyReceivablePayment(tx, {
          business_id: businessId,
          customerId: receivable.customer_id,
          customerName: names.get(receivable.customer_id) ?? null,
          receivableId: receivable.id,
          userId,
          amount,
          payment_method: dto.payment_method,
          notes: dto.notes ? `Faktur ${invoice.invoice_number} · ${dto.notes}` : `Faktur ${invoice.invoice_number}`,
          paid_to_drawer: dto.paid_to_drawer,
          outlet_id: dto.outlet_id,
        });
        remaining = remaining.minus(amount);
      }
    });
    return this.getOne(businessId, id);
  }

  // =====================================================================
  // HELPER
  // =====================================================================

  private async today(businessId: string): Promise<string> {
    const business = await this.prisma.business.findUnique({ where: { id: businessId }, select: { timezone: true } });
    return zonedParts(new Date(), resolveTimeZone(business?.timezone)).date;
  }

  private assertDates(issueDate: string, dueDate: string | null) {
    if (dueDate && dueDate < issueDate) throw new BadRequestException("Jatuh tempo tidak boleh sebelum tanggal faktur");
  }

  private linkRows(inputs: InvoiceTransactionInputDto[]) {
    return inputs.map((input, index) => ({ transaction_id: input.transaction_id, label: input.label ?? null, sort_order: index }));
  }

  private async lockInvoice(tx: Prisma.TransactionClient, businessId: string, id: string) {
    // Kunci baris faktur: ubah, batal, dan pembayaran paralel antre di sini.
    await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${id}::uuid AND business_id = ${businessId}::uuid FOR UPDATE`;
    const invoice = await tx.invoice.findFirst({ where: { id, business_id: businessId } });
    if (!invoice) throw new NotFoundException("Faktur tidak ditemukan");
    return invoice;
  }

  /**
   * Validasi transaksi calon bagian faktur. Baris transaksi dikunci (FOR UPDATE,
   * kunci yang sama dengan void/refund) supaya transaksi tidak dibatalkan atau
   * dimasukkan ke faktur lain di antara pengecekan dan penyimpanan.
   */
  private async resolveTransactions(
    tx: Prisma.TransactionClient,
    businessId: string,
    inputs: InvoiceTransactionInputDto[],
    invoiceId: string | null,
  ) {
    const ids = inputs.map((i) => i.transaction_id);
    if (new Set(ids).size !== ids.length) throw new BadRequestException("Ada transaksi yang dipilih dua kali");

    const sortedIds = [...ids].sort();
    await tx.$queryRaw`
      SELECT id FROM transactions
      WHERE business_id = ${businessId}::uuid AND id = ANY(${sortedIds}::uuid[])
      ORDER BY id
      FOR UPDATE
    `;
    const rows = await tx.transaction.findMany({
      where: { business_id: businessId, id: { in: ids } },
      select: { id: true, transaction_number: true, outlet_id: true, customer_id: true, status: true, transaction_type: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const id of ids) {
      const row = byId.get(id);
      if (!row) throw new NotFoundException("Transaksi tidak ditemukan");
      if (row.transaction_type !== "sale" || row.status !== "completed") {
        throw new BadRequestException(
          `Transaksi ${row.transaction_number} tidak bisa masuk faktur — hanya penjualan yang sudah selesai (bukan open bill, batal, atau refund)`,
        );
      }
    }

    const taken = await tx.invoiceTransaction.findFirst({
      where: {
        transaction_id: { in: ids },
        invoice: { cancelled_at: null, ...(invoiceId ? { id: { not: invoiceId } } : {}) },
      },
      select: { transaction: { select: { transaction_number: true } }, invoice: { select: { invoice_number: true } } },
    });
    if (taken) {
      throw new BadRequestException(
        `Transaksi ${taken.transaction.transaction_number} sudah ada di faktur ${taken.invoice.invoice_number}`,
      );
    }

    const customerIds = [...new Set(rows.map((r) => r.customer_id).filter((c): c is string => !!c))];
    if (customerIds.length > 1) throw new BadRequestException("Transaksi yang dipilih berasal dari pelanggan yang berbeda");
    return { outletId: byId.get(ids[0])!.outlet_id, customerId: customerIds[0] ?? null };
  }

  private async linkedCustomer(tx: Prisma.TransactionClient, invoiceId: string) {
    const linked = await tx.invoiceTransaction.findFirst({
      where: { invoice_id: invoiceId, transaction: { customer_id: { not: null } } },
      select: { transaction: { select: { customer_id: true } } },
    });
    return linked?.transaction.customer_id ?? null;
  }

  /** Pelanggan faktur = pelanggan transaksinya; boleh diisi manual bila transaksinya tanpa pelanggan. */
  private async resolveCustomer(
    tx: Prisma.TransactionClient,
    businessId: string,
    requested: string | null,
    fromTransactions: string | null,
  ): Promise<string | null> {
    if (fromTransactions && requested && requested !== fromTransactions) {
      throw new BadRequestException("Pelanggan faktur harus sama dengan pelanggan di transaksinya");
    }
    const customerId = fromTransactions ?? requested;
    if (!customerId) return null;
    const customer = await tx.customer.findFirst({ where: { id: customerId, business_id: businessId }, select: { id: true } });
    if (!customer) throw new NotFoundException("Pelanggan tidak ditemukan");
    return customer.id;
  }

  /**
   * Nomor faktur per usaha, reset bulanan: FKT/2026/12/0001. Counter memakai
   * document_counters dengan outlet tertua usaha sebagai jangkar (tabelnya per
   * outlet), jadi nomornya tetap satu urutan walau usaha punya banyak outlet.
   */
  private async nextInvoiceNumber(tx: Prisma.TransactionClient, businessId: string, today: string) {
    const anchor = await tx.outlet.findFirst({
      where: { business_id: businessId },
      orderBy: [{ created_at: "asc" }, { id: "asc" }],
      select: { id: true },
    });
    if (!anchor) throw new BadRequestException("Usaha belum punya outlet");
    const period = dateOnly(`${today.slice(0, 7)}-01`);
    const counter = await tx.documentCounter.upsert({
      where: {
        business_id_outlet_id_doc_type_period: { business_id: businessId, outlet_id: anchor.id, doc_type: "invoice", period },
      },
      create: { business_id: businessId, outlet_id: anchor.id, doc_type: "invoice", period, last_number: 1 },
      update: { last_number: { increment: 1 } },
    });
    return `FKT/${today.slice(0, 4)}/${today.slice(5, 7)}/${String(counter.last_number).padStart(4, "0")}`;
  }
}
