import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { addDays, dateOnly, resolveTimeZone } from "../../common/utils/business-time";
import { COUNTED_STATUSES } from "../../common/utils/transaction-status";
import { ReportService } from "../report/report.service";
import { daysBetween, periodWindows, type PeriodWindow } from "./dashboard-period";
import type { DashboardPeriod, UpdateSalesTargetDto } from "./dto/dashboard.dto";

const ZERO = new Prisma.Decimal(0);
const dec = (value: Prisma.Decimal | string | number | null | undefined) => new Prisma.Decimal(value ?? 0);
const money = (value: Prisma.Decimal) => value.toFixed(2);

interface SalesRow {
  sales: Prisma.Decimal | null;
  count: bigint;
  gross_profit: Prisma.Decimal | null;
}

/** Aksi yang tampil di "Aktivitas sensitif". */
const SENSITIVE_ACTIONS: string[] = [
  AUDIT_ACTIONS.VOID_TRANSACTION,
  AUDIT_ACTIONS.CANCEL_OPEN_BILL,
  AUDIT_ACTIONS.REFUND_TRANSACTION,
  AUDIT_ACTIONS.UPDATE_ITEM_PRICE,
  AUDIT_ACTIONS.UPDATE_OUTLET_ITEM_PRICE,
  AUDIT_ACTIONS.ADJUST_STOCK,
  AUDIT_ACTIONS.UPDATE_EXPENSE,
  AUDIT_ACTIONS.DELETE_EXPENSE,
  AUDIT_ACTIONS.CANCEL_PURCHASE_PAYMENT,
  AUDIT_ACTIONS.RETURN_PURCHASE_ORDER,
  AUDIT_ACTIONS.CANCEL_COMMISSION_PAYMENT,
  AUDIT_ACTIONS.CREATE_USER,
  AUDIT_ACTIONS.UPDATE_USER,
  AUDIT_ACTIONS.UPDATE_USER_PERMISSIONS,
  AUDIT_ACTIONS.CHANGE_PASSWORD,
  AUDIT_ACTIONS.CASH_MOVEMENT,
  AUDIT_ACTIONS.CANCEL_RECEIVABLE_PAYMENT,
  AUDIT_ACTIONS.RESET_PASSWORD,
];
const ACTIVITY_PAGE = 20;

/**
 * Angka Dashboard memakai aturan yang sama dengan Laporan (v_daily_sales):
 * penjualan = total transaksi selesai (refund mengurangi) pada waktu SELESAI,
 * laba kotor = total − pajak − HPP.
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reports: ReportService,
  ) {}

  async overview(businessId: string, query: { outlet_id?: string; period?: DashboardPeriod }, now = new Date()) {
    const period = query.period ?? "today";
    const outletId = query.outlet_id;
    const [timeZone, outlets] = await Promise.all([this.timeZone(businessId), this.outlets(businessId, outletId)]);
    const { today, current, comparisons } = periodWindows(period, now, timeZone);
    // "Hari ini": pengeluaran bertanggal (tanpa jam) tidak bisa dibandingkan per jam.
    const comparesExpenses = period !== "today";

    const [metrics, compared, hasData] = await Promise.all([
      this.metrics(businessId, outletId, current),
      Promise.all(
        comparisons.map(async (w) => ({
          key: w.key,
          from: w.from,
          to: w.to,
          ...(await this.metrics(businessId, outletId, w)),
          ...(comparesExpenses ? {} : { expenses: null, net_profit: null }),
        })),
      ),
      this.prisma.transaction.findFirst({
        where: { business_id: businessId, status: { in: COUNTED_STATUSES } },
        select: { id: true },
      }),
    ]);

    const trendFrom = period === "today" ? addDays(today, -13) : current.from;
    const range = { outlet_id: outletId, from: current.from, to: current.to };
    const [hourly, trend, topItems, methods, staff, targets, outletRows] = await Promise.all([
      period === "today" ? this.hourly(businessId, outletId, timeZone, current, comparisons[1]) : Promise.resolve(null),
      this.trend(businessId, outletId, timeZone, periodWindows("month", now, timeZone).current, trendFrom, today),
      this.reports.topItems(businessId, { ...range, limit: 5 }),
      this.reports.paymentMethods(businessId, range),
      this.staff(businessId, outletId, current),
      this.targetProgress(businessId, outlets.map((o) => o.id), now, timeZone),
      !outletId && outlets.length > 1 ? this.byOutlet(businessId, outlets, current) : Promise.resolve(null),
    ]);

    return {
      period,
      range: { from: current.from, to: current.to },
      generated_at: now.toISOString(),
      timezone: timeZone,
      has_data: !!hasData,
      metrics,
      comparisons: compared,
      hourly,
      trend,
      top_items: topItems,
      payment_methods: methods,
      staff,
      targets,
      outlets: outletRows,
    };
  }

  // ------------------------------------------------------------------ target

  async listTargets(businessId: string) {
    const outlets = await this.prisma.outlet.findMany({
      where: { business_id: businessId, deleted_at: null, is_active: true },
      select: { id: true, name: true, sales_target: true },
      orderBy: { created_at: "asc" },
    });
    return outlets.map((o) => ({
      outlet_id: o.id,
      outlet_name: o.name,
      daily_amount: o.sales_target?.daily_amount?.toFixed(2) ?? null,
      monthly_amount: o.sales_target?.monthly_amount?.toFixed(2) ?? null,
    }));
  }

  async updateTarget(businessId: string, actor: AuditActor, outletId: string, dto: UpdateSalesTargetDto) {
    await this.outlets(businessId, outletId);
    const data = {
      daily_amount: dto.daily_amount === null ? null : dec(String(dto.daily_amount)),
      monthly_amount: dto.monthly_amount === null ? null : dec(String(dto.monthly_amount)),
    };
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.outletSalesTarget.findFirst({ where: { outlet_id: outletId, business_id: businessId } });
      await tx.outletSalesTarget.upsert({
        where: { outlet_id: outletId },
        create: { outlet_id: outletId, business_id: businessId, ...data },
        update: data,
      });
      await writeAuditLog(tx, {
        businessId,
        userId: actor.userId,
        action: AUDIT_ACTIONS.UPDATE_SALES_TARGET,
        entityType: "outlet",
        entityId: outletId,
        oldValue: {
          daily_amount: before?.daily_amount?.toString() ?? null,
          monthly_amount: before?.monthly_amount?.toString() ?? null,
        },
        newValue: {
          daily_amount: data.daily_amount?.toString() ?? null,
          monthly_amount: data.monthly_amount?.toString() ?? null,
        },
        ip: actor.ip,
      });
    });
    return this.listTargets(businessId);
  }

  /** Realisasi hanya dihitung dari outlet yang punya target. */
  private async targetProgress(businessId: string, outletIds: string[], now: Date, timeZone: string) {
    const rows = await this.prisma.outletSalesTarget.findMany({
      where: { business_id: businessId, outlet_id: { in: outletIds } },
    });
    const progress = async (field: "daily_amount" | "monthly_amount", window: PeriodWindow) => {
      const withTarget = rows.filter((r) => r[field] !== null);
      if (withTarget.length === 0) return null;
      const actual = await Promise.all(withTarget.map((r) => this.sales(businessId, r.outlet_id, window)));
      return {
        target: money(withTarget.reduce((sum, r) => sum.plus(r[field]!), ZERO)),
        actual: money(actual.reduce((sum, r) => sum.plus(r.sales), ZERO)),
        outlet_count: withTarget.length,
      };
    };
    const month = periodWindows("month", now, timeZone).current;
    const [daily, monthly] = await Promise.all([
      progress("daily_amount", periodWindows("today", now, timeZone).current),
      progress("monthly_amount", month),
    ]);
    const [year, monthNumber, day] = month.to.split("-").map(Number);
    return { daily, monthly, day_of_month: day, days_in_month: new Date(Date.UTC(year, monthNumber, 0)).getUTCDate() };
  }

  // --------------------------------------------------------------- aktivitas

  async activity(businessId: string, before?: string) {
    const logs = await this.prisma.auditLog.findMany({
      where: {
        business_id: businessId,
        action: { in: SENSITIVE_ACTIONS },
        ...(before ? { created_at: { lt: new Date(before) } } : {}),
      },
      include: { user: { select: { id: true, name: true } } },
      orderBy: { created_at: "desc" },
      take: ACTIVITY_PAGE,
    });
    const ids = (type: string) => logs.flatMap((l) => (l.entity_type === type && l.entity_id ? [l.entity_id] : []));
    // outlet_item_price memakai id produk sebagai entity_id.
    const [transactions, items, variants, users, orders, inventory, customers] = await Promise.all([
      this.prisma.transaction.findMany({
        where: { business_id: businessId, id: { in: ids("transaction") } },
        select: { id: true, transaction_number: true, total: true },
      }),
      this.prisma.item.findMany({
        where: { business_id: businessId, id: { in: [...ids("item"), ...ids("outlet_item_price")] } },
        select: { id: true, name: true },
      }),
      this.prisma.itemVariant.findMany({
        where: { id: { in: ids("item_variant") }, item: { business_id: businessId } },
        select: { id: true, name: true, item: { select: { name: true } } },
      }),
      this.prisma.user.findMany({ where: { business_id: businessId, id: { in: ids("user") } }, select: { id: true, name: true } }),
      this.prisma.purchaseOrder.findMany({
        where: { business_id: businessId, id: { in: ids("purchase_order") } },
        select: { id: true, po_number: true },
      }),
      this.prisma.inventory.findMany({
        where: { id: { in: ids("inventory") }, outlet: { business_id: businessId } },
        select: { id: true, item: { select: { name: true } }, variant: { select: { name: true } }, outlet: { select: { name: true } } },
      }),
      this.prisma.customer.findMany({ where: { business_id: businessId, id: { in: ids("customer") } }, select: { id: true, name: true } }),
    ]);

    const subjects = new Map<string, { label: string; href: string | null; amount?: string }>();
    for (const t of transactions) subjects.set(t.id, { label: t.transaction_number, href: `/receipt/${t.id}`, amount: t.total.toFixed(2) });
    for (const i of items) subjects.set(i.id, { label: i.name, href: "/catalog" });
    for (const v of variants) subjects.set(v.id, { label: `${v.item.name} · ${v.name}`, href: "/catalog" });
    for (const u of users) subjects.set(u.id, { label: u.name, href: "/settings#pengguna" });
    for (const o of orders) subjects.set(o.id, { label: o.po_number, href: `/purchases/${o.id}` });
    for (const c of customers) subjects.set(c.id, { label: c.name ?? "Pelanggan", href: `/customers/${c.id}` });
    for (const row of inventory) {
      subjects.set(row.id, {
        label: `${row.item.name}${row.variant ? ` · ${row.variant.name}` : ""} (${row.outlet.name})`,
        href: "/stock",
      });
    }

    return {
      items: logs.map((log) => ({
        id: log.id,
        action: log.action,
        created_at: log.created_at.toISOString(),
        user: log.user,
        subject: (log.entity_id && subjects.get(log.entity_id)) || null,
        old_value: log.old_value,
        new_value: log.new_value,
      })),
      next_before: logs.length === ACTIVITY_PAGE ? logs[logs.length - 1].created_at.toISOString() : null,
    };
  }

  // ----------------------------------------------------------------- hitungan

  private outletFilter(outletId: string | undefined) {
    return outletId ? Prisma.sql`AND outlet_id = ${outletId}` : Prisma.empty;
  }

  private async sales(businessId: string, outletId: string | undefined, window: PeriodWindow) {
    const [row] = await this.prisma.$queryRaw<SalesRow[]>`
      SELECT
        sum(total) AS sales,
        count(*) FILTER (WHERE transaction_type = 'sale') AS count,
        sum(total - tax_total - total_cost) AS gross_profit
      FROM transactions
      WHERE business_id = ${businessId} ${this.outletFilter(outletId)}
        AND status IN ('completed', 'refunded', 'partially_refunded')
        AND coalesce(completed_at, created_at) >= ${window.start}
        AND coalesce(completed_at, created_at) < ${window.until}
    `;
    return { sales: dec(row.sales), count: Number(row.count), gross_profit: dec(row.gross_profit) };
  }

  private async expenses(businessId: string, outletId: string | undefined, window: PeriodWindow) {
    const result = await this.prisma.expense.aggregate({
      where: {
        business_id: businessId,
        deleted_at: null,
        ...(outletId ? { outlet_id: outletId } : {}),
        expense_date: { gte: dateOnly(window.from), lte: dateOnly(window.to) },
      },
      _sum: { amount: true },
    });
    return dec(result._sum.amount);
  }

  private async metrics(businessId: string, outletId: string | undefined, window: PeriodWindow) {
    const [sales, expenses] = await Promise.all([
      this.sales(businessId, outletId, window),
      this.expenses(businessId, outletId, window),
    ]);
    return {
      sales: money(sales.sales),
      transaction_count: sales.count,
      average: money(sales.count > 0 ? sales.sales.dividedBy(sales.count) : ZERO),
      gross_profit: money(sales.gross_profit),
      expenses: money(expenses) as string | null,
      net_profit: money(sales.gross_profit.minus(expenses)) as string | null,
    };
  }

  private async hourly(businessId: string, outletId: string | undefined, timeZone: string, current: PeriodWindow, previous: PeriodWindow) {
    const load = (from: Date, to: Date) => this.prisma.$queryRaw<Array<{ hour: number; sales: Prisma.Decimal; count: bigint }>>`
      SELECT
        extract(hour FROM coalesce(completed_at, created_at) AT TIME ZONE ${timeZone})::int AS hour,
        sum(total) AS sales,
        count(*) FILTER (WHERE transaction_type = 'sale') AS count
      FROM transactions
      WHERE business_id = ${businessId} ${this.outletFilter(outletId)}
        AND status IN ('completed', 'refunded', 'partially_refunded')
        AND coalesce(completed_at, created_at) >= ${from}
        AND coalesce(completed_at, created_at) < ${to}
      GROUP BY 1
    `;
    // Pembanding digambar sehari penuh supaya terlihat sisa hari yang biasa terjadi.
    const fullPrevious = new Date(previous.start.getTime() + 24 * 60 * 60 * 1000);
    const [now, before] = await Promise.all([load(current.start, current.until), load(previous.start, fullPrevious)]);
    return Array.from({ length: 24 }, (_, hour) => {
      const row = now.find((r) => r.hour === hour);
      return {
        hour,
        sales: money(dec(row?.sales)),
        count: Number(row?.count ?? 0),
        compare_sales: money(dec(before.find((r) => r.hour === hour)?.sales)),
      };
    });
  }

  private async trend(businessId: string, outletId: string | undefined, timeZone: string, month: PeriodWindow, from: string, to: string) {
    const start = periodWindows("today", new Date(`${from}T12:00:00Z`), timeZone).current.start;
    const rows = await this.prisma.$queryRaw<Array<{ day: string } & SalesRow>>`
      SELECT
        to_char(coalesce(completed_at, created_at) AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day,
        sum(total) AS sales,
        count(*) FILTER (WHERE transaction_type = 'sale') AS count,
        sum(total - tax_total - total_cost) AS gross_profit
      FROM transactions
      WHERE business_id = ${businessId} ${this.outletFilter(outletId)}
        AND status IN ('completed', 'refunded', 'partially_refunded')
        AND coalesce(completed_at, created_at) >= ${start}
        AND coalesce(completed_at, created_at) < ${month.until}
      GROUP BY 1
    `;
    return daysBetween(from, to).map((date) => {
      const row = rows.find((r) => r.day === date);
      return { date, sales: money(dec(row?.sales)), count: Number(row?.count ?? 0), gross_profit: money(dec(row?.gross_profit)) };
    });
  }

  private async byOutlet(businessId: string, outlets: Array<{ id: string; name: string }>, window: PeriodWindow) {
    const rows = await Promise.all(
      outlets.map(async (o) => ({ outlet_id: o.id as string | null, name: o.name, ...(await this.metrics(businessId, o.id, window)) })),
    );
    // Pengeluaran tanpa outlet (mis. sewa kantor, komisi) tetap mengurangi laba gabungan.
    const total = await this.expenses(businessId, undefined, window);
    const assigned = rows.reduce((sum, r) => sum.plus(r.expenses ?? 0), ZERO);
    // Sisa = tanpa outlet atau milik outlet yang sudah dinonaktifkan.
    const rest = total.minus(assigned);
    return {
      rows: rows.sort((a, b) => Number(b.sales) - Number(a.sales)),
      unassigned_expenses: money(rest),
    };
  }

  /** Kinerja & koreksi per orang: penjualan dan diskon (kasir), refund & pembatalan (pelaku). */
  private async staff(businessId: string, outletId: string | undefined, window: PeriodWindow) {
    const completed = { gte: window.start, lt: window.until };
    const base: Prisma.TransactionWhereInput = {
      business_id: businessId,
      ...(outletId ? { outlet_id: outletId } : {}),
      status: { in: COUNTED_STATUSES },
      completed_at: completed,
    };
    const [groups, voidLogs] = await Promise.all([
      this.prisma.transaction.groupBy({
        by: ["cashier_id", "transaction_type"],
        where: base,
        _sum: { total: true, discount_total: true },
        _count: { _all: true },
      }),
      this.prisma.auditLog.findMany({
        where: { business_id: businessId, action: AUDIT_ACTIONS.VOID_TRANSACTION, created_at: completed },
        select: { user_id: true, entity_id: true },
      }),
    ]);
    const voided = await this.prisma.transaction.findMany({
      where: {
        business_id: businessId,
        ...(outletId ? { outlet_id: outletId } : {}),
        id: { in: voidLogs.flatMap((l) => (l.entity_id ? [l.entity_id] : [])) },
      },
      select: { id: true, total: true },
    });

    const rows = new Map<string, { sales: Prisma.Decimal; count: number; discount: Prisma.Decimal; refunds: number; refund_amount: Prisma.Decimal; voids: number; void_amount: Prisma.Decimal }>();
    const rowOf = (id: string) => {
      const row = rows.get(id) ?? { sales: ZERO, count: 0, discount: ZERO, refunds: 0, refund_amount: ZERO, voids: 0, void_amount: ZERO };
      rows.set(id, row);
      return row;
    };
    for (const g of groups) {
      const row = rowOf(g.cashier_id);
      if (g.transaction_type === "refund") {
        row.refunds += g._count._all;
        row.refund_amount = row.refund_amount.plus(dec(g._sum.total).abs());
      } else {
        row.count += g._count._all;
        row.sales = row.sales.plus(g._sum.total ?? 0);
        row.discount = row.discount.plus(g._sum.discount_total ?? 0);
      }
    }
    for (const log of voidLogs) {
      const transaction = voided.find((t) => t.id === log.entity_id);
      if (!transaction || !log.user_id) continue;
      const row = rowOf(log.user_id);
      row.voids += 1;
      row.void_amount = row.void_amount.plus(transaction.total);
    }
    const users = await this.prisma.user.findMany({
      where: { business_id: businessId, id: { in: [...rows.keys()] } },
      select: { id: true, name: true },
    });
    return [...rows.entries()]
      .map(([id, r]) => ({
        user_id: id,
        name: users.find((u) => u.id === id)?.name ?? "—",
        sales: money(r.sales),
        transaction_count: r.count,
        discount: money(r.discount),
        refund_count: r.refunds,
        refund_amount: money(r.refund_amount),
        void_count: r.voids,
        void_amount: money(r.void_amount),
      }))
      .sort((a, b) => Number(b.sales) - Number(a.sales));
  }

  private async timeZone(businessId: string) {
    const business = await this.prisma.business.findFirst({ where: { id: businessId }, select: { timezone: true } });
    return resolveTimeZone(business?.timezone);
  }

  /** Outlet dalam cakupan; outlet asing → 404. */
  async outlets(businessId: string, outletId?: string) {
    const outlets = await this.prisma.outlet.findMany({
      where: { business_id: businessId, deleted_at: null, ...(outletId ? { id: outletId } : { is_active: true }) },
      select: { id: true, name: true },
      orderBy: { created_at: "asc" },
    });
    if (outletId && outlets.length === 0) throw new NotFoundException("Outlet tidak ditemukan");
    return outlets;
  }
}
