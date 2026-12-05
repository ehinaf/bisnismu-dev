import { Injectable } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { addDays, dateOnly, resolveTimeZone, zonedDayStart, zonedParts } from "../../common/utils/business-time";
import { CashdrawerService } from "../cashdrawer/cashdrawer.service";
import { InventoryService } from "../inventory/inventory.service";
import { DashboardService } from "./dashboard.service";

export type AttentionSeverity = "high" | "medium" | "low";

export interface AttentionItem {
  /** Jenis masalah — web memakainya untuk memilih ikon. */
  kind:
    | "shift_stale" | "drawer_closed" | "cash_difference"
    | "stock_out" | "stock_low"
    | "held_orders"
    | "supplier_overdue" | "supplier_due" | "delivery_late"
    | "kasbon_overdue" | "kasbon_due"
    | "booking_late" | "booking_pending" | "booking_unpaid"
    | "commission_unpaid"
    | "preorder_late" | "preorder_soon";
  severity: AttentionSeverity;
  count: number;
  /** Nilai rupiah terkait, bila ada. */
  amount: string | null;
  /** Nama outlet / contoh barang. */
  detail: string | null;
  /** Outlet yang perlu dipilih sebelum membuka halaman tujuan. */
  outlet_id: string | null;
}

const HOUR = 60 * 60 * 1000;
/** Sama dengan penanda umur merah di Order ditahan. */
const STALE_ORDER_MS = 2 * HOUR;
const LATE_DELIVERY_DAYS = 7;
const DUE_SOON_DAYS = 3;
const LATE_BOOKING_MS = 15 * 60_000;
const SEVERITY_ORDER: Record<AttentionSeverity, number> = { high: 0, medium: 1, low: 2 };

const sum = (values: Array<Prisma.Decimal>) => values.reduce((total, v) => total.plus(v), new Prisma.Decimal(0));

/** "Perlu perhatian" dan keadaan laci per outlet — keadaan SAAT INI, bukan per periode. */
@Injectable()
export class AttentionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboard: DashboardService,
    private readonly cashdrawer: CashdrawerService,
    private readonly inventory: InventoryService,
  ) {}

  async list(businessId: string, outletId?: string, now = new Date()) {
    const [outlets, business, settings] = await Promise.all([
      this.dashboard.outlets(businessId, outletId),
      this.prisma.business.findFirst({ where: { id: businessId }, select: { timezone: true } }),
      this.prisma.businessSetting.findUnique({ where: { business_id: businessId } }),
    ]);
    const timeZone = resolveTimeZone(business?.timezone);
    const today = zonedParts(now, timeZone).date;
    const todayStart = zonedDayStart(today, timeZone);
    const outletIds = outlets.map((o) => o.id);
    const items: AttentionItem[] = [];
    const add = (item: Omit<AttentionItem, "amount" | "detail" | "outlet_id"> & Partial<AttentionItem>) => {
      if (item.count > 0) items.push({ amount: null, detail: null, outlet_id: null, ...item });
    };

    // ------------------------------------------------------- laci per outlet
    const drawers = await Promise.all(
      outlets.map(async (outlet) => {
        const [open, lastClosed] = await Promise.all([
          this.cashdrawer.getCurrent(businessId, outlet.id),
          this.prisma.cashDrawerSession.findFirst({
            where: { outlet_id: outlet.id, status: "closed", outlet: { business_id: businessId } },
            orderBy: { closed_at: "desc" },
            include: { closer: { select: { name: true } } },
          }),
        ]);
        const difference =
          lastClosed?.closing_balance && lastClosed.expected_balance
            ? lastClosed.closing_balance.minus(lastClosed.expected_balance)
            : null;
        const stale = !!open && open.opened_at < todayStart;
        if (stale) add({ kind: "shift_stale", severity: "high", count: 1, detail: outlet.name, outlet_id: outlet.id });
        if (!open) add({ kind: "drawer_closed", severity: "low", count: 1, detail: outlet.name, outlet_id: outlet.id });
        if (difference && !difference.isZero() && lastClosed!.closed_at! >= new Date(todayStart.getTime() - 24 * HOUR)) {
          add({ kind: "cash_difference", severity: "medium", count: 1, amount: difference.toFixed(2), detail: outlet.name, outlet_id: outlet.id });
        }
        return {
          outlet_id: outlet.id,
          outlet_name: outlet.name,
          open: open
            ? {
                opened_at: open.opened_at.toISOString(),
                opened_by: open.opener?.name ?? null,
                expected_balance: open.summary.expected_balance,
                sales_total: open.summary.sales_total,
                sale_count: open.summary.sale_count,
                stale,
              }
            : null,
          last_closed: lastClosed?.closed_at
            ? {
                closed_at: lastClosed.closed_at.toISOString(),
                closed_by: lastClosed.closer?.name ?? null,
                difference: difference?.toFixed(2) ?? null,
              }
            : null,
        };
      }),
    );

    // ----------------------------------------------------------------- stok
    for (const outlet of outlets) {
      const low = await this.inventory.lowStock(businessId, outlet.id);
      const empty = low.filter((r) => r.quantity_on_hand.lessThanOrEqualTo(0));
      const running = low.filter((r) => r.quantity_on_hand.greaterThan(0));
      const sample = (rows: typeof low) =>
        `${outlet.name}: ${rows.slice(0, 3).map((r) => (r.variant_name ? `${r.item_name} · ${r.variant_name}` : r.item_name)).join(", ")}${rows.length > 3 ? "…" : ""}`;
      if (empty.length) add({ kind: "stock_out", severity: "high", count: empty.length, detail: sample(empty), outlet_id: outlet.id });
      if (running.length) add({ kind: "stock_low", severity: "medium", count: running.length, detail: sample(running), outlet_id: outlet.id });
    }

    // --------------------------------------------------------- order ditahan
    const held = await this.prisma.transaction.groupBy({
      by: ["outlet_id"],
      // Pesanan berjadwal memang terbuka berhari-hari — punya penanda sendiri di bawah.
      where: {
        business_id: businessId,
        outlet_id: { in: outletIds },
        status: "open",
        scheduled_at: null,
        created_at: { lt: new Date(now.getTime() - STALE_ORDER_MS) },
      },
      _count: { _all: true },
      _sum: { total: true },
    });
    for (const group of held) {
      add({
        kind: "held_orders",
        severity: "medium",
        count: group._count._all,
        amount: (group._sum.total ?? new Prisma.Decimal(0)).toFixed(2),
        detail: outlets.find((o) => o.id === group.outlet_id)?.name ?? null,
        outlet_id: group.outlet_id,
      });
    }

    // -------------------------------------------------------------- supplier
    const orders = await this.prisma.purchaseOrder.findMany({
      where: { business_id: businessId, outlet_id: { in: outletIds }, status: { in: ["ordered", "partially_received", "received"] } },
      select: { status: true, total_amount: true, amount_paid: true, due_date: true, ordered_at: true, created_at: true },
    });
    const soon = dateOnly(addDays(today, DUE_SOON_DAYS));
    const unpaid = orders
      .map((o) => ({ ...o, left: o.total_amount.minus(o.amount_paid) }))
      .filter((o) => o.left.greaterThan(0) && o.due_date);
    const overdue = unpaid.filter((o) => o.due_date! < dateOnly(today));
    const due = unpaid.filter((o) => o.due_date! >= dateOnly(today) && o.due_date! <= soon);
    add({ kind: "supplier_overdue", severity: "high", count: overdue.length, amount: sum(overdue.map((o) => o.left)).toFixed(2) });
    add({ kind: "supplier_due", severity: "medium", count: due.length, amount: sum(due.map((o) => o.left)).toFixed(2) });
    const lateBefore = zonedDayStart(addDays(today, -(LATE_DELIVERY_DAYS - 1)), timeZone);
    const late = orders.filter((o) => o.status !== "received" && (o.ordered_at ?? o.created_at) < lateBefore);
    add({ kind: "delivery_late", severity: "medium", count: late.length });

    // ---------------------------------------------------------------- kasbon
    // Piutang melekat pada pelanggan, bukan outlet.
    if (settings?.enable_kasbon) {
      const receivables = await this.prisma.customerReceivable.findMany({
        where: { business_id: businessId, status: { in: ["outstanding", "partially_paid"] }, due_date: { lte: soon } },
        select: { amount: true, amount_paid: true, due_date: true },
      });
      const rows = receivables.map((r) => ({ ...r, left: r.amount.minus(r.amount_paid) })).filter((r) => r.left.greaterThan(0));
      const past = rows.filter((r) => r.due_date! < dateOnly(today));
      const near = rows.filter((r) => r.due_date! >= dateOnly(today));
      add({ kind: "kasbon_overdue", severity: "high", count: past.length, amount: sum(past.map((r) => r.left)).toFixed(2) });
      add({ kind: "kasbon_due", severity: "low", count: near.length, amount: sum(near.map((r) => r.left)).toFixed(2) });
    }

    // --------------------------------------------------------------- booking
    if (settings?.enable_bookings) {
      for (const outlet of outlets) {
        const count = (where: Prisma.BookingWhereInput) =>
          this.prisma.booking.count({ where: { business_id: businessId, outlet_id: outlet.id, ...where } });
        const [lateCount, pending, unpaidCount] = await Promise.all([
          count({ status: { in: ["pending", "confirmed"] }, transaction_id: null, scheduled_at: { lt: new Date(now.getTime() - LATE_BOOKING_MS) } }),
          count({ status: "pending", transaction_id: null, scheduled_at: { gte: new Date(now.getTime() - LATE_BOOKING_MS) } }),
          count({ status: "completed", transaction_id: null }),
        ]);
        const base = { detail: outlet.name, outlet_id: outlet.id };
        add({ kind: "booking_late", severity: "medium", count: lateCount, ...base });
        add({ kind: "booking_pending", severity: "low", count: pending, ...base });
        add({ kind: "booking_unpaid", severity: "high", count: unpaidCount, ...base });
      }
    }

    // --------------------------------------------------------------- pesanan
    if (settings?.enable_preorders) {
      const dayAfterTomorrow = zonedDayStart(addDays(today, 2), timeZone);
      for (const outlet of outlets) {
        const open = await this.prisma.transaction.findMany({
          where: { business_id: businessId, outlet_id: outlet.id, status: "open", scheduled_at: { not: null, lt: dayAfterTomorrow } },
          select: { scheduled_at: true, total: true },
        });
        // Lewat jam antar tapi belum diselesaikan (lunas) di kasir.
        const late = open.filter((o) => o.scheduled_at! < now);
        const soon = open.filter((o) => o.scheduled_at! >= now);
        const base = { detail: outlet.name, outlet_id: outlet.id };
        add({ kind: "preorder_late", severity: "medium", count: late.length, amount: sum(late.map((o) => o.total)).toFixed(2), ...base });
        add({ kind: "preorder_soon", severity: "low", count: soon.length, amount: sum(soon.map((o) => o.total)).toFixed(2), ...base });
      }
    }

    // ---------------------------------------------------------------- komisi
    if (settings?.enable_commission) {
      const groups = await this.prisma.commissionEntry.groupBy({
        by: ["user_id"],
        where: { business_id: businessId, is_paid: false },
        _sum: { amount: true },
      });
      const owed = groups.map((g) => g._sum.amount ?? new Prisma.Decimal(0)).filter((a) => a.greaterThan(0));
      add({ kind: "commission_unpaid", severity: "low", count: owed.length, amount: sum(owed).toFixed(2) });
    }

    items.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
    return { items, drawers };
  }
}
