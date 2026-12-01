import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { nextDate, resolveTimeZone, zonedDayStart } from "../../common/utils/business-time";
import { DateRangeQueryDto } from "./dto/date-range-query.dto";
import { toCsv } from "./csv.util";
import { COUNTED_STATUSES } from "../../common/utils/transaction-status";

type ScopedRangeQuery = Omit<DateRangeQueryDto, "outlet_id"> & { outlet_id?: string };

@Injectable()
export class ReportService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertOutletInBusiness(business_id: string, outlet_id: string) {
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outlet_id, business_id, deleted_at: null } });
    if (!outlet) throw new NotFoundException("Outlet tidak ditemukan");
  }

  // Untuk kolom DATE (sales_date di view — sudah tanggal lokal usaha — dan
  // expense_date): bandingkan tanggal kalender apa adanya. Pakai `lt` awal hari
  // BERIKUTNYA (bukan `lte`) supaya seluruh hari "to" ikut terhitung.
  private dateRange(from?: string, to?: string) {
    if (!from && !to) return undefined;
    const exclusiveUpperBound = to ? new Date(new Date(to).getTime() + 24 * 60 * 60 * 1000) : undefined;
    return {
      ...(from ? { gte: new Date(from) } : {}),
      ...(exclusiveUpperBound ? { lt: exclusiveUpperBound } : {}),
    };
  }

  // Untuk kolom TIMESTAMPTZ (completed_at — penjualan dihitung di hari transaksi
  // SELESAI, sama dengan v_daily_sales): "tanggal 21" berarti 00:00–24:00 jam
  // dinding usaha, bukan jam UTC — di WIB, 21 Okt dimulai 20 Okt 17:00 UTC.
  private timestampRange(timeZone: string, from?: string, to?: string) {
    if (!from && !to) return undefined;
    return {
      ...(from ? { gte: zonedDayStart(from.slice(0, 10), timeZone) } : {}),
      ...(to ? { lt: zonedDayStart(nextDate(to.slice(0, 10)), timeZone) } : {}),
    };
  }

  private async businessTimeZone(business_id: string): Promise<string> {
    const business = await this.prisma.business.findUnique({ where: { id: business_id }, select: { timezone: true } });
    return resolveTimeZone(business?.timezone);
  }

  receivables(business_id: string) {
    return this.prisma.v_outstanding_receivables.findMany({
      where: { business_id },
      orderBy: { due_date: "asc" },
    });
  }

  async dailySales(business_id: string, query: DateRangeQueryDto) {
    await this.assertOutletInBusiness(business_id, query.outlet_id);
    const salesDate = this.dateRange(query.from, query.to);
    const rows = await this.prisma.v_daily_sales.findMany({
      where: {
        business_id,
        outlet_id: query.outlet_id,
        ...(salesDate ? { sales_date: salesDate } : {}),
      },
      orderBy: { sales_date: "asc" },
    });

    // transaction_count datang sebagai BigInt dari view (COUNT(*) Postgres) -
    // JSON.stringify tidak bisa serialize BigInt, jadi dikonversi ke number di sini.
    return rows.map((r) => ({ ...r, transaction_count: Number(r.transaction_count) }));
  }

  /** `outlet_id` kosong (hanya dari Dashboard) = semua outlet bisnis ini. */
  async topItems(business_id: string, query: ScopedRangeQuery) {
    if (query.outlet_id) await this.assertOutletInBusiness(business_id, query.outlet_id);
    const completedAt = this.timestampRange(await this.businessTimeZone(business_id), query.from, query.to);
    const transaction: Prisma.TransactionWhereInput = {
      business_id,
      outlet_id: query.outlet_id,
      status: { in: COUNTED_STATUSES },
      ...(completedAt ? { completed_at: completedAt } : {}),
    };

    const rows = await this.prisma.transactionItem.groupBy({
      by: ["item_id", "item_name_snapshot"],
      where: { transaction },
      _sum: { quantity: true, subtotal: true },
      orderBy: { _sum: { subtotal: "desc" } },
      take: query.limit ?? 10,
    });
    if (rows.length === 0) return [];

    const itemIds = rows.flatMap((r) => (r.item_id ? [r.item_id] : []));
    // HPP = Σ (modal saat terjual × qty), jadi dikelompokkan juga per modal. Baris
    // refund yang barangnya TIDAK kembali ke stok (ada `notes`) tidak mengurangi
    // HPP — sama dengan total_cost transaksi refund.
    const [costRows, items] = await Promise.all([
      this.prisma.transactionItem.groupBy({
        by: ["item_id", "item_name_snapshot", "unit_cost_snapshot"],
        where: {
          transaction,
          item_name_snapshot: { in: rows.map((r) => r.item_name_snapshot) },
          OR: [{ refunded_item_id: null }, { notes: null }],
        },
        _sum: { quantity: true },
      }),
      this.prisma.item.findMany({
        where: { business_id, id: { in: itemIds } },
        select: { id: true, unit: { select: { symbol: true } } },
      }),
    ]);

    const keyOf = (r: { item_id: string | null; item_name_snapshot: string }) =>
      JSON.stringify([r.item_id, r.item_name_snapshot]);
    const costs = new Map<string, Prisma.Decimal>();
    for (const r of costRows) {
      const cost = new Prisma.Decimal(r.unit_cost_snapshot).times(r._sum.quantity ?? 0);
      costs.set(keyOf(r), (costs.get(keyOf(r)) ?? new Prisma.Decimal(0)).plus(cost));
    }
    const units = new Map(items.map((i) => [i.id, i.unit?.symbol ?? null]));

    return rows.map((r) => ({
      item_id: r.item_id,
      item_name: r.item_name_snapshot,
      unit_symbol: r.item_id ? (units.get(r.item_id) ?? null) : null,
      total_qty: r._sum.quantity,
      total_revenue: r._sum.subtotal,
      total_cost: (costs.get(keyOf(r)) ?? new Prisma.Decimal(0)).toDecimalPlaces(2),
    }));
  }

  // Penjualan per cara bayar. Tunai dihitung bersih (setelah kembalian) dan kasbon
  // berdiri sendiri, sehingga jumlah semua baris = total penjualan — rumus yang
  // sama dengan ringkasan shift di Kas & Laci.
  async paymentMethods(business_id: string, query: ScopedRangeQuery) {
    if (query.outlet_id) await this.assertOutletInBusiness(business_id, query.outlet_id);
    const completedAt = this.timestampRange(await this.businessTimeZone(business_id), query.from, query.to);
    const transaction: Prisma.TransactionWhereInput = {
      business_id,
      outlet_id: query.outlet_id,
      status: { in: COUNTED_STATUSES },
      ...(completedAt ? { completed_at: completedAt } : {}),
    };

    const [groups, channels, changeAgg] = await Promise.all([
      this.prisma.payment.groupBy({
        by: ["payment_channel_id", "channel_name_snapshot", "is_receivable"],
        where: { transaction },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.paymentChannel.findMany({ where: { business_id }, select: { id: true, channel_type: true } }),
      this.prisma.transaction.aggregate({ where: transaction, _sum: { change_due: true } }),
    ]);

    const types = new Map(channels.map((c) => [c.id, c.channel_type]));
    const byMethod = new Map<
      string,
      { channel_name: string; channel_type: string; transaction_count: number; total_amount: Prisma.Decimal }
    >();
    for (const g of groups) {
      const type = g.is_receivable
        ? "receivable"
        : ((g.payment_channel_id ? types.get(g.payment_channel_id) : undefined) ?? "other");
      const name = g.is_receivable ? "Kasbon" : g.channel_name_snapshot;
      const key = JSON.stringify([type, name]);
      const row = byMethod.get(key) ?? {
        channel_name: name,
        channel_type: type,
        transaction_count: 0,
        total_amount: new Prisma.Decimal(0),
      };
      row.transaction_count += g._count._all;
      row.total_amount = row.total_amount.plus(g._sum.amount ?? 0);
      byMethod.set(key, row);
    }

    const result = [...byMethod.values()];
    // Kembalian hanya keluar dari tunai; bila ada lebih dari satu kanal tunai,
    // dikurangkan dari yang terbesar.
    const [mainCash] = result
      .filter((r) => r.channel_type === "cash")
      .sort((a, b) => b.total_amount.comparedTo(a.total_amount));
    if (mainCash) mainCash.total_amount = mainCash.total_amount.minus(changeAgg._sum.change_due ?? 0);

    return result.sort((a, b) => b.total_amount.comparedTo(a.total_amount));
  }

  async profitLoss(business_id: string, query: DateRangeQueryDto) {
    await this.assertOutletInBusiness(business_id, query.outlet_id);
    const salesDate = this.dateRange(query.from, query.to);
    const expenseDate = this.dateRange(query.from, query.to);

    const salesRows = await this.prisma.v_daily_sales.findMany({
      where: {
        business_id,
        outlet_id: query.outlet_id,
        ...(salesDate ? { sales_date: salesDate } : {}),
      },
    });

    const grossSales = salesRows.reduce((sum, r) => sum.plus(r.gross_sales), new Prisma.Decimal(0));
    const totalDiscounts = salesRows.reduce((sum, r) => sum.plus(r.total_discounts), new Prisma.Decimal(0));
    const totalTaxes = salesRows.reduce((sum, r) => sum.plus(r.total_taxes), new Prisma.Decimal(0));
    const grossProfit = salesRows.reduce((sum, r) => sum.plus(r.gross_profit), new Prisma.Decimal(0));

    const expensesByCategory = await this.expensesByCategory(business_id, {
      outlet_id: query.outlet_id,
      ...(expenseDate ? { expense_date: expenseDate } : {}),
    });
    const totalExpenses = expensesByCategory.reduce((sum, c) => sum.plus(c.total_amount), new Prisma.Decimal(0));
    const netProfit = grossProfit.minus(totalExpenses);

    return {
      transaction_count: salesRows.reduce((sum, r) => sum + Number(r.transaction_count), 0),
      gross_sales: grossSales,
      total_discounts: totalDiscounts,
      total_taxes: totalTaxes,
      gross_profit: grossProfit,
      total_expenses: totalExpenses,
      expenses_by_category: expensesByCategory,
      net_profit: netProfit,
    };
  }

  /** Pengeluaran per kategori, terbesar dulu; tanpa kategori = satu baris sendiri. */
  private async expensesByCategory(business_id: string, where: Prisma.ExpenseWhereInput) {
    const groups = await this.prisma.expense.groupBy({
      by: ["category_id"],
      where: { ...where, business_id, deleted_at: null },
      _sum: { amount: true },
    });
    const categories = await this.prisma.expenseCategory.findMany({
      where: { business_id, id: { in: groups.flatMap((g) => (g.category_id ? [g.category_id] : [])) } },
      select: { id: true, name: true },
    });
    const names = new Map(categories.map((c) => [c.id, c.name]));

    return groups
      .map((g) => ({
        category_id: g.category_id,
        category_name: (g.category_id ? names.get(g.category_id) : undefined) ?? "Tanpa kategori",
        total_amount: new Prisma.Decimal(g._sum.amount ?? 0),
      }))
      .sort((a, b) => b.total_amount.comparedTo(a.total_amount));
  }

  async exportDailySalesCsv(business_id: string, query: DateRangeQueryDto): Promise<string> {
    const rows = await this.dailySales(business_id, query);
    return toCsv(
      rows.map((r) => ({
        Tanggal: r.sales_date.toISOString().slice(0, 10),
        Transaksi: r.transaction_count.toString(),
        Penjualan: r.gross_sales.toFixed(2),
        Diskon: r.total_discounts.toFixed(2),
        Pajak: r.total_taxes.toFixed(2),
        "Laba kotor": r.gross_profit.toFixed(2),
      })),
    );
  }

  async exportExpensesCsv(business_id: string, query: DateRangeQueryDto): Promise<string> {
    await this.assertOutletInBusiness(business_id, query.outlet_id);
    const expenseDate = this.dateRange(query.from, query.to);

    const expenses = await this.prisma.expense.findMany({
      where: {
        business_id,
        deleted_at: null,
        outlet_id: query.outlet_id,
        ...(expenseDate ? { expense_date: expenseDate } : {}),
      },
      include: { category: { select: { name: true } } },
      orderBy: { expense_date: "asc" },
    });

    return toCsv(
      expenses.map((e) => ({
        Tanggal: e.expense_date.toISOString().slice(0, 10),
        Kategori: e.category?.name ?? "",
        Jumlah: e.amount.toFixed(2),
        Keterangan: e.description ?? "",
      })),
    );
  }
}
