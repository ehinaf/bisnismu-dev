import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { addDays, resolveTimeZone, zonedDayStart, zonedParts } from "../../common/utils/business-time";
import { toCsv } from "../report/csv.util";
import { CashdrawerService } from "../cashdrawer/cashdrawer.service";
import { CreatePurchaseOrderDto, PurchaseOrderLineDto } from "./dto/create-purchase-order.dto";
import { CreateSupplierDto } from "./dto/create-supplier.dto";
import {
  CancelPurchasePaymentDto,
  ClosePurchaseOrderDto,
  ListPurchaseOrdersQueryDto,
  PayPurchaseOrderDto,
  ReceivePurchaseOrderDto,
  RefundPurchaseOrderDto,
  ReturnPurchaseOrderDto,
  UpdatePurchaseOrderDto,
} from "./dto/update-purchase-order.dto";
import { UpdateSupplierDto } from "./dto/update-supplier.dto";

interface LockedInventory {
  id: string;
  quantity_on_hand: Prisma.Decimal | string;
  avg_cost: Prisma.Decimal | string;
}

interface LockedOrder {
  id: string;
  status: string;
  outlet_id: string;
  po_number: string;
  supplier_id: string | null;
  total_amount: Prisma.Decimal | string;
  amount_paid: Prisma.Decimal | string;
}

/** Status yang sudah punya kewajiban ke supplier (barang dipesan/diterima). */
const PAYABLE_STATUSES = ["ordered", "partially_received", "received"];

const ORDER_INCLUDE = {
  outlet: { select: { id: true, name: true } },
  supplier: { select: { id: true, name: true, phone: true, contact_person: true } },
  items: {
    include: {
      item: { select: { id: true, name: true, unit: { select: { symbol: true } } } },
      variant: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.PurchaseOrderInclude;

const money = (value: Prisma.Decimal) => value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
const lineValue = (line: Pick<PurchaseOrderLineDto, "quantity_ordered" | "unit_cost">) =>
  new Prisma.Decimal(String(line.quantity_ordered)).times(String(line.unit_cost));
const dateOnly = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00.000Z`);

@Injectable()
export class ProcurementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cashdrawer: CashdrawerService,
  ) {}

  // ---------------------------------------------------------------- supplier

  listSuppliers(businessId: string) {
    return this.prisma.supplier.findMany({ where: { business_id: businessId, deleted_at: null }, orderBy: { name: "asc" } });
  }

  createSupplier(businessId: string, dto: CreateSupplierDto) {
    return this.prisma.supplier.create({ data: { ...dto, business_id: businessId } });
  }

  async updateSupplier(businessId: string, id: string, dto: UpdateSupplierDto) {
    await this.getSupplier(businessId, id);
    return this.prisma.supplier.update({ where: { id }, data: dto });
  }

  async softDeleteSupplier(businessId: string, id: string) {
    await this.getSupplier(businessId, id);
    const activeOrders = await this.prisma.purchaseOrder.count({
      where: { business_id: businessId, supplier_id: id, status: { in: ["draft", "ordered", "partially_received"] } },
    });
    if (activeOrders > 0) throw new ConflictException("Supplier masih memiliki purchase order yang belum selesai");
    return this.prisma.supplier.update({ where: { id }, data: { deleted_at: new Date() } });
  }

  // ---------------------------------------------------------- purchase order

  /**
   * Halaman pertama: SEMUA PO yang masih perlu ditindaklanjuti (draf, ditunggu,
   * atau belum lunas) + `limit` PO terbaru. Halaman berikutnya: `before` = waktu
   * dibuat PO tertua yang sudah dimuat.
   */
  async listPurchaseOrders(businessId: string, query: ListPurchaseOrdersQueryDto = {}) {
    const limit = query.limit ?? 200;
    const where: Prisma.PurchaseOrderWhereInput = {
      business_id: businessId,
      ...(query.supplier_id ? { supplier_id: query.supplier_id } : {}),
      ...(query.before ? { created_at: { lt: new Date(query.before) } } : {}),
    };
    const recent = await this.prisma.purchaseOrder.findMany({ where, include: ORDER_INCLUDE, orderBy: { created_at: "desc" }, take: limit });
    const nextBefore = recent.length === limit ? recent[recent.length - 1].created_at.toISOString() : null;
    if (query.before) return { items: recent, next_before: nextBefore };

    const active = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM purchase_orders
      WHERE business_id = ${businessId}
        AND (status IN ('draft', 'ordered', 'partially_received') OR (status = 'received' AND total_amount > amount_paid))
    `;
    const loaded = new Set(recent.map((o) => o.id));
    const missing = active.map((r) => r.id).filter((id) => !loaded.has(id));
    const older = missing.length
      ? await this.prisma.purchaseOrder.findMany({ where: { ...where, id: { in: missing } }, include: ORDER_INCLUDE, orderBy: { created_at: "desc" } })
      : [];
    return { items: [...recent, ...older], next_before: nextBefore };
  }

  /** Angka ringkasan dari SELURUH PO (tidak terbatas halaman daftar). */
  async summary(businessId: string) {
    const timeZone = await this.businessTimeZone(businessId);
    const today = zonedParts(new Date(), timeZone).date;
    // Menunggu ≥ 7 hari kalender lokal = dipesan sebelum awal hari (hari ini − 6).
    const lateBefore = zonedDayStart(addDays(today, -6), timeZone);
    const todayDate = new Date(`${today}T00:00:00.000Z`);
    type Row = {
      supplier_id: string | null;
      total_count: bigint;
      open_count: bigint;
      incoming_count: bigint;
      incoming_value: Prisma.Decimal;
      incoming_late: bigint;
      draft_count: bigint;
      draft_value: Prisma.Decimal;
      spent: Prisma.Decimal;
      debt_count: bigint;
      debt_total: Prisma.Decimal;
      overdue: bigint;
      last_ordered_at: Date | null;
    };
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT
        supplier_id,
        count(*) AS total_count,
        count(*) FILTER (WHERE status IN ('draft', 'ordered', 'partially_received')) AS open_count,
        count(*) FILTER (WHERE status IN ('ordered', 'partially_received')) AS incoming_count,
        coalesce(sum(total_amount) FILTER (WHERE status IN ('ordered', 'partially_received')), 0) AS incoming_value,
        count(*) FILTER (WHERE status IN ('ordered', 'partially_received') AND coalesce(ordered_at, created_at) < ${lateBefore}) AS incoming_late,
        count(*) FILTER (WHERE status = 'draft') AS draft_count,
        coalesce(sum(total_amount) FILTER (WHERE status = 'draft'), 0) AS draft_value,
        coalesce(sum(total_amount) FILTER (WHERE status IN ('ordered', 'partially_received', 'received')), 0) AS spent,
        count(*) FILTER (WHERE status IN ('ordered', 'partially_received', 'received') AND total_amount > amount_paid) AS debt_count,
        coalesce(sum(total_amount - amount_paid) FILTER (WHERE status IN ('ordered', 'partially_received', 'received') AND total_amount > amount_paid), 0) AS debt_total,
        count(*) FILTER (WHERE status IN ('ordered', 'partially_received', 'received') AND total_amount > amount_paid AND due_date < ${todayDate}) AS overdue,
        max(coalesce(ordered_at, created_at)) FILTER (WHERE status IN ('ordered', 'partially_received', 'received')) AS last_ordered_at
      FROM purchase_orders
      WHERE business_id = ${businessId}
      GROUP BY supplier_id
    `;
    const sumNumber = (key: keyof Row) => rows.reduce((total, row) => total + Number(row[key] as bigint), 0);
    const sumMoney = (key: keyof Row) =>
      rows.reduce((total, row) => total.plus(new Prisma.Decimal(row[key] as Prisma.Decimal)), new Prisma.Decimal(0)).toFixed(2);
    return {
      incoming: { count: sumNumber("incoming_count"), value: sumMoney("incoming_value"), late: sumNumber("incoming_late") },
      drafts: { count: sumNumber("draft_count"), value: sumMoney("draft_value") },
      debt: { total: sumMoney("debt_total"), count: sumNumber("debt_count"), overdue: sumNumber("overdue") },
      suppliers: rows
        .filter((row) => row.supplier_id)
        .map((row) => ({
          supplier_id: row.supplier_id!,
          count: Number(row.total_count),
          open: Number(row.open_count),
          spent: new Prisma.Decimal(row.spent).toFixed(2),
          debt: new Prisma.Decimal(row.debt_total).toFixed(2),
          overdue: Number(row.overdue),
          last_ordered_at: row.last_ordered_at?.toISOString() ?? null,
        })),
    };
  }

  /** Harga beli terakhir per barang/varian per supplier, dari PO yang sudah dipesan. */
  async lastCosts(businessId: string) {
    const rows = await this.prisma.$queryRaw<
      Array<{ item_id: string; variant_id: string | null; supplier_id: string | null; supplier_name: string | null; unit_cost: Prisma.Decimal; po_number: string; date: Date }>
    >`
      SELECT DISTINCT ON (i.item_id, i.variant_id, o.supplier_id)
        i.item_id, i.variant_id, o.supplier_id, s.name AS supplier_name, i.unit_cost, o.po_number,
        coalesce(o.ordered_at, o.created_at) AS date
      FROM purchase_order_items i
      JOIN purchase_orders o ON o.id = i.purchase_order_id
      LEFT JOIN suppliers s ON s.id = o.supplier_id
      WHERE o.business_id = ${businessId} AND o.status NOT IN ('draft', 'cancelled')
      ORDER BY i.item_id, i.variant_id, o.supplier_id, coalesce(o.ordered_at, o.created_at) DESC
    `;
    return rows.map((row) => ({ ...row, unit_cost: new Prisma.Decimal(row.unit_cost).toFixed(2), date: row.date.toISOString() }));
  }

  /** Detail PO: kontak supplier, riwayat penerimaan, dan pembayaran (termasuk yang dibatalkan). */
  async getPurchaseOrder(businessId: string, id: string) {
    const order = await this.prisma.purchaseOrder.findFirst({
      where: { id, business_id: businessId },
      include: {
        ...ORDER_INCLUDE,
        supplier: { select: { id: true, name: true, phone: true, contact_person: true, email: true, address: true } },
        creator: { select: { id: true, name: true } },
        payments: { orderBy: { paid_at: "desc" }, include: { creator: { select: { id: true, name: true } } } },
        attachments: {
          where: { deleted_at: null },
          orderBy: { created_at: "desc" },
          select: { id: true, created_at: true, creator: { select: { id: true, name: true } } },
        },
      },
    });
    if (!order) throw new NotFoundException("Purchase order tidak ditemukan");

    const movements = await this.prisma.stockMovement.findMany({
      where: {
        reference_type: "purchase_order",
        reference_id: id,
        movement_type: { in: ["purchase_in", "return_out"] },
        inventory: { outlet: { business_id: businessId } },
      },
      include: { inventory: { select: { item_id: true, variant_id: true } }, creator: { select: { id: true, name: true } } },
      orderBy: { created_at: "asc" },
    });
    // Satu penerimaan = satu transaksi DB: baris dari orang yang sama dalam beberapa detik digabung.
    type Receipt = {
      /** receipt = barang datang; return = diretur ke supplier (jumlah negatif). */
      kind: "receipt" | "return";
      received_at: Date;
      by: { id: string; name: string } | null;
      reason: string | null;
      lines: Array<{ purchase_order_item_id: string | null; quantity: string; unit_cost: string | null }>;
    };
    const receipts: Receipt[] = [];
    for (const movement of movements) {
      const last = receipts[receipts.length - 1];
      const kind = movement.movement_type === "return_out" ? "return" : "receipt";
      const sameReceipt =
        last &&
        last.kind === kind &&
        (last.by?.id ?? null) === (movement.creator?.id ?? null) &&
        movement.created_at.getTime() - last.received_at.getTime() < 5000;
      const receipt: Receipt = sameReceipt
        ? last
        : {
            kind,
            received_at: movement.created_at,
            by: movement.creator,
            reason: kind === "return" ? (movement.notes?.split(" — ")[1] ?? null) : null,
            lines: [],
          };
      if (!sameReceipt) receipts.push(receipt);
      const line = order.items.find(
        (l) => l.item_id === movement.inventory.item_id && l.variant_id === movement.inventory.variant_id,
      );
      receipt.lines.push({
        purchase_order_item_id: line?.id ?? null,
        quantity: movement.quantity.toString(),
        unit_cost: movement.unit_cost?.toString() ?? null,
      });
    }

    const closed = await this.prisma.auditLog.findFirst({
      where: { business_id: businessId, entity_type: "purchase_order", entity_id: id, action: AUDIT_ACTIONS.CLOSE_PURCHASE_ORDER },
      orderBy: { created_at: "desc" },
      select: { new_value: true },
    });
    const closeReason = (closed?.new_value as { reason?: string } | null)?.reason ?? null;

    return { ...order, receipts: receipts.reverse(), close_reason: closeReason };
  }

  async createPurchaseOrder(businessId: string, actor: AuditActor, dto: CreatePurchaseOrderDto) {
    await this.assertOutlet(businessId, dto.outlet_id);
    if (dto.supplier_id) await this.getSupplier(businessId, dto.supplier_id);
    await this.assertOrderItems(businessId, dto.items.map((line) => ({ itemId: line.item_id, variantId: line.variant_id })));
    const total = money(dto.items.reduce((sum, line) => sum.plus(lineValue(line)), new Prisma.Decimal(0)));
    const userId = actor.userId;
    // Tanggal di nomor PO mengikuti zona waktu usaha, bukan UTC.
    const day = zonedParts(new Date(), await this.businessTimeZone(businessId)).date.replace(/-/g, "");

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.create({
        data: {
          business_id: businessId,
          outlet_id: dto.outlet_id,
          supplier_id: dto.supplier_id,
          po_number: `PO-${day}-${randomUUID().slice(0, 8).toUpperCase()}`,
          total_amount: total,
          due_date: dto.due_date ? dateOnly(dto.due_date) : undefined,
          notes: dto.notes?.trim() || undefined,
          created_by: userId,
          items: { create: dto.items.map((line) => this.lineData(line)) },
        },
      });
      await writeAuditLog(tx, {
        businessId,
        userId,
        action: AUDIT_ACTIONS.CREATE_PURCHASE_ORDER,
        entityType: "purchase_order",
        entityId: order.id,
        newValue: { po_number: order.po_number, outlet_id: order.outlet_id, supplier_id: order.supplier_id, total_amount: total.toString(), status: "draft" },
        ip: actor.ip,
      });
      return tx.purchaseOrder.findFirstOrThrow({ where: { id: order.id, business_id: businessId }, include: ORDER_INCLUDE });
    });
  }

  /** Ubah PO draft: outlet, supplier, jatuh tempo, catatan, dan/atau seluruh baris barang. */
  async updatePurchaseOrder(businessId: string, actor: AuditActor, id: string, dto: UpdatePurchaseOrderDto) {
    if (dto.outlet_id) await this.assertOutlet(businessId, dto.outlet_id);
    if (dto.supplier_id) await this.getSupplier(businessId, dto.supplier_id);
    if (dto.items) await this.assertOrderItems(businessId, dto.items.map((line) => ({ itemId: line.item_id, variantId: line.variant_id })));

    return this.prisma.$transaction(async (tx) => {
      const locked = await this.lockPurchaseOrder(tx, businessId, id);
      if (locked.status !== "draft") throw new ConflictException("Hanya PO draft yang dapat diubah");
      const current = await tx.purchaseOrder.findFirstOrThrow({ where: { id, business_id: businessId }, include: { items: true } });

      const data: Prisma.PurchaseOrderUncheckedUpdateInput = {};
      if (dto.outlet_id !== undefined) data.outlet_id = dto.outlet_id;
      if (dto.supplier_id !== undefined) data.supplier_id = dto.supplier_id;
      if (dto.due_date !== undefined) data.due_date = dto.due_date ? dateOnly(dto.due_date) : null;
      if (dto.notes !== undefined) data.notes = dto.notes?.trim() || null;
      if (dto.items) {
        await tx.purchaseOrderItem.deleteMany({ where: { purchase_order_id: id } });
        await tx.purchaseOrderItem.createMany({ data: dto.items.map((line) => ({ ...this.lineData(line), purchase_order_id: id })) });
        data.total_amount = money(dto.items.reduce((sum, line) => sum.plus(lineValue(line)), new Prisma.Decimal(0)));
      }
      const updated = await tx.purchaseOrder.update({ where: { id }, data, include: { items: true } });

      await writeAuditLog(tx, {
        businessId,
        userId: actor.userId,
        action: AUDIT_ACTIONS.UPDATE_PURCHASE_ORDER,
        entityType: "purchase_order",
        entityId: id,
        oldValue: this.orderSnapshot(current),
        newValue: this.orderSnapshot(updated),
        ip: actor.ip,
      });
      return tx.purchaseOrder.findFirstOrThrow({ where: { id, business_id: businessId }, include: ORDER_INCLUDE });
    });
  }

  async orderPurchaseOrder(businessId: string, actor: AuditActor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockPurchaseOrder(tx, businessId, id);
      if (order.status !== "draft") throw new ConflictException("Hanya PO draft yang dapat dipesan");
      await tx.purchaseOrder.update({ where: { id }, data: { status: "ordered", ordered_at: new Date() } });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.ORDER_PURCHASE_ORDER, entityType: "purchase_order", entityId: id, oldValue: { status: "draft" }, newValue: { status: "ordered" }, ip: actor.ip });
      return tx.purchaseOrder.findFirstOrThrow({ where: { id, business_id: businessId }, include: ORDER_INCLUDE });
    });
  }

  async cancelPurchaseOrder(businessId: string, actor: AuditActor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockPurchaseOrder(tx, businessId, id);
      if (order.status !== "draft" && order.status !== "ordered") throw new ConflictException("PO ini tidak dapat dibatalkan");
      if (new Prisma.Decimal(order.amount_paid).greaterThan(0)) {
        throw new ConflictException("PO ini sudah dibayar sebagian. Batalkan dulu pembayarannya sebelum membatalkan PO.");
      }
      await tx.purchaseOrder.update({ where: { id }, data: { status: "cancelled" } });
      await writeAuditLog(tx, { businessId, userId: actor.userId, action: AUDIT_ACTIONS.CANCEL_PURCHASE_ORDER, entityType: "purchase_order", entityId: id, oldValue: { status: order.status }, newValue: { status: "cancelled" }, ip: actor.ip });
      return tx.purchaseOrder.findFirstOrThrow({ where: { id, business_id: businessId }, include: ORDER_INCLUDE });
    });
  }

  /** `canSetCost` false (kasir/staf ber-izin terima barang): harga nota tidak boleh diubah. */
  async receivePurchaseOrder(businessId: string, actor: AuditActor, id: string, dto: ReceivePurchaseOrderDto, canSetCost = true) {
    if (!canSetCost && dto.items.some((line) => line.unit_cost !== undefined)) {
      throw new BadRequestException("Hanya manajemen yang bisa mengubah harga nota.");
    }
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockPurchaseOrder(tx, businessId, id);
      if (order.status !== "ordered" && order.status !== "partially_received") throw new ConflictException("PO harus berstatus dipesan atau diterima sebagian");
      const orderItems = await tx.purchaseOrderItem.findMany({ where: { purchase_order_id: id }, orderBy: [{ item_id: "asc" }, { variant_id: "asc" }] });
      const receiveById = new Map(dto.items.map((line) => [line.id, line]));
      if (dto.items.some((line) => !orderItems.some((orderItem) => orderItem.id === line.id))) throw new BadRequestException("Baris penerimaan tidak termasuk PO ini");
      const costChanges: Array<{ id: string; from: string; to: string }> = [];

      for (const orderItem of orderItems) {
        const line = receiveById.get(orderItem.id);
        if (!line) continue;
        const receiving = new Prisma.Decimal(String(line.quantity));
        const ordered = new Prisma.Decimal(orderItem.quantity_ordered);
        const alreadyReceived = new Prisma.Decimal(orderItem.quantity_received);
        if (alreadyReceived.plus(receiving).greaterThan(ordered)) throw new BadRequestException("Jumlah diterima melebihi jumlah yang dipesan");
        const poCost = new Prisma.Decimal(orderItem.unit_cost);
        // Harga di nota boleh berbeda dari PO; berlaku untuk penerimaan ini dan sisa barisnya.
        const unitCost = line.unit_cost !== undefined ? new Prisma.Decimal(String(line.unit_cost)) : poCost;
        if (!unitCost.equals(poCost)) costChanges.push({ id: orderItem.id, from: poCost.toString(), to: unitCost.toString() });

        const inventory = await this.lockInventory(tx, order.outlet_id, orderItem.item_id, orderItem.variant_id);
        const previousQty = new Prisma.Decimal(inventory.quantity_on_hand);
        const nextQty = previousQty.plus(receiving);
        // Stok lama kosong → HPP barang masuk. Stok lama tanpa HPP rata-rata (mis. stok awal)
        // dinilai dengan HPP katalog, bukan nol — nol akan menyeret rata-rata ke bawah.
        let nextAvgCost = unitCost;
        if (previousQty.greaterThan(0)) {
          const average = new Prisma.Decimal(inventory.avg_cost);
          const catalog = average.greaterThan(0) ? average : await this.catalogCost(tx, businessId, orderItem.item_id, orderItem.variant_id);
          const previousCost = catalog.greaterThan(0) ? catalog : unitCost;
          nextAvgCost = previousQty.times(previousCost).plus(receiving.times(unitCost)).dividedBy(nextQty).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        }

        await tx.inventory.update({ where: { id: inventory.id }, data: { quantity_on_hand: nextQty, avg_cost: nextAvgCost } });
        await tx.purchaseOrderItem.update({
          where: { id: orderItem.id },
          data: { quantity_received: alreadyReceived.plus(receiving), ...(unitCost.equals(poCost) ? {} : { unit_cost: unitCost }) },
        });
        await tx.stockMovement.create({ data: { inventory_id: inventory.id, movement_type: "purchase_in", quantity: receiving, unit_cost: unitCost, reference_type: "purchase_order", reference_id: id, notes: order.po_number, created_by: actor.userId } });
      }

      const updatedItems = await tx.purchaseOrderItem.findMany({ where: { purchase_order_id: id } });
      const complete = updatedItems.every((line) => new Prisma.Decimal(line.quantity_received).greaterThanOrEqualTo(line.quantity_ordered));
      const status = complete ? "received" : "partially_received";
      const total = await this.computeTotal(tx, id, updatedItems, false);
      await tx.purchaseOrder.update({ where: { id }, data: { status, total_amount: total, ...(complete ? { received_at: new Date() } : {}) } });
      await writeAuditLog(tx, {
        businessId,
        userId: actor.userId,
        action: AUDIT_ACTIONS.RECEIVE_PURCHASE_ORDER,
        entityType: "purchase_order",
        entityId: id,
        oldValue: { status: order.status, total_amount: new Prisma.Decimal(order.total_amount).toString() },
        newValue: {
          status,
          total_amount: total.toString(),
          items: dto.items.map((line) => ({ id: line.id, quantity: String(line.quantity) })),
          ...(costChanges.length > 0 ? { cost_changes: costChanges } : {}),
        },
        ip: actor.ip,
      });
      return tx.purchaseOrder.findFirstOrThrow({ where: { id, business_id: businessId }, include: ORDER_INCLUDE });
    });
  }

  /** Sisa barang tidak akan datang: PO selesai, total = nilai yang benar-benar diterima. */
  async closePurchaseOrder(businessId: string, actor: AuditActor, id: string, dto: ClosePurchaseOrderDto) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockPurchaseOrder(tx, businessId, id);
      if (order.status !== "partially_received") throw new ConflictException("Hanya PO yang diterima sebagian yang bisa ditutup");
      const items = await tx.purchaseOrderItem.findMany({ where: { purchase_order_id: id } });
      const total = await this.computeTotal(tx, id, items, true);
      await tx.purchaseOrder.update({ where: { id }, data: { status: "received", received_at: new Date(), total_amount: total } });
      await writeAuditLog(tx, {
        businessId,
        userId: actor.userId,
        action: AUDIT_ACTIONS.CLOSE_PURCHASE_ORDER,
        entityType: "purchase_order",
        entityId: id,
        oldValue: { status: order.status, total_amount: new Prisma.Decimal(order.total_amount).toString() },
        newValue: { status: "received", total_amount: total.toString(), reason: dto.reason.trim() },
        ip: actor.ip,
      });
      return tx.purchaseOrder.findFirstOrThrow({ where: { id, business_id: businessId }, include: ORDER_INCLUDE });
    });
  }

  // ---------------------------------------------------- pembayaran supplier

  async payPurchaseOrder(businessId: string, actor: AuditActor, id: string, dto: PayPurchaseOrderDto) {
    if (dto.paid_from_drawer && dto.method !== "cash") throw new BadRequestException("Hanya pembayaran tunai yang bisa diambil dari laci.");
    const paidAt = await this.paymentInstant(businessId, dto.paid_on, !!dto.paid_from_drawer);
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockPurchaseOrder(tx, businessId, id);
      if (!PAYABLE_STATUSES.includes(order.status)) throw new ConflictException("PO harus sudah dipesan sebelum dibayar");
      const amount = new Prisma.Decimal(String(dto.amount));
      const paid = new Prisma.Decimal(order.amount_paid);
      const outstanding = new Prisma.Decimal(order.total_amount).minus(paid);
      if (!outstanding.greaterThan(0)) throw new BadRequestException("PO ini sudah lunas");
      if (amount.greaterThan(outstanding)) throw new BadRequestException(`Pembayaran melebihi sisa tagihan (Rp${outstanding.toFixed(0)})`);

      const payment = await tx.purchaseOrderPayment.create({
        data: {
          business_id: businessId,
          purchase_order_id: id,
          amount,
          method: dto.method,
          paid_from_drawer: !!dto.paid_from_drawer,
          notes: dto.notes?.trim() || null,
          paid_at: paidAt,
          created_by: actor.userId,
        },
      });
      await tx.purchaseOrder.update({ where: { id }, data: { amount_paid: paid.plus(amount) } });
      if (dto.paid_from_drawer) {
        await this.cashdrawer.payPurchase(tx, {
          business_id: businessId,
          userId: actor.userId,
          purchase_payment_id: payment.id,
          outlet_id: order.outlet_id,
          amount,
          label: await this.paymentLabel(tx, order),
        });
      }
      await writeAuditLog(tx, {
        businessId,
        userId: actor.userId,
        action: AUDIT_ACTIONS.PAY_PURCHASE_ORDER,
        entityType: "purchase_order",
        entityId: id,
        oldValue: { amount_paid: paid.toString() },
        newValue: { payment_id: payment.id, amount: amount.toString(), method: dto.method, paid_from_drawer: !!dto.paid_from_drawer, paid_at: paidAt.toISOString(), amount_paid: paid.plus(amount).toString() },
        ip: actor.ip,
      });
      return this.getPurchaseOrderIn(tx, businessId, id);
    });
  }

  async cancelPurchasePayment(businessId: string, actor: AuditActor, id: string, paymentId: string, dto: CancelPurchasePaymentDto) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockPurchaseOrder(tx, businessId, id);
      const payment = await tx.purchaseOrderPayment.findFirst({ where: { id: paymentId, purchase_order_id: id, business_id: businessId, deleted_at: null } });
      if (!payment) throw new NotFoundException("Pembayaran tidak ditemukan atau sudah dibatalkan");
      const paid = new Prisma.Decimal(order.amount_paid);
      const nextPaid = paid.minus(payment.amount);
      if (nextPaid.isNegative()) {
        throw new ConflictException("Batalkan dulu catatan uang kembali dari supplier sebelum membatalkan pembayaran ini.");
      }
      await tx.purchaseOrderPayment.update({ where: { id: payment.id }, data: { deleted_at: new Date(), cancel_reason: dto.reason.trim() } });
      await tx.purchaseOrder.update({ where: { id }, data: { amount_paid: nextPaid } });
      const drawerRefunded = payment.paid_from_drawer
        ? await this.cashdrawer.refundPurchase(tx, { business_id: businessId, userId: actor.userId, purchase_payment_id: payment.id, label: await this.paymentLabel(tx, order) })
        : false;
      await writeAuditLog(tx, {
        businessId,
        userId: actor.userId,
        action: AUDIT_ACTIONS.CANCEL_PURCHASE_PAYMENT,
        entityType: "purchase_order",
        entityId: id,
        oldValue: { payment_id: payment.id, amount: payment.amount.toString(), method: payment.method, paid_at: payment.paid_at.toISOString(), paid_from_drawer: payment.paid_from_drawer, amount_paid: paid.toString() },
        newValue: { reason: dto.reason.trim(), amount_paid: nextPaid.toString(), drawer_refunded: drawerRefunded },
        ip: actor.ip,
      });
      return this.getPurchaseOrderIn(tx, businessId, id);
    });
  }

  // ------------------------------------------------------ retur & refund

  /** Retur barang yang sudah diterima: stok keluar (return_out), tagihan turun sebesar nilai retur. */
  async returnPurchaseOrder(businessId: string, actor: AuditActor, id: string, dto: ReturnPurchaseOrderDto) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockPurchaseOrder(tx, businessId, id);
      if (order.status !== "partially_received" && order.status !== "received") {
        throw new ConflictException("Hanya barang yang sudah diterima yang bisa diretur");
      }
      const orderItems = await tx.purchaseOrderItem.findMany({
        where: { purchase_order_id: id },
        include: { item: { select: { name: true } }, variant: { select: { name: true } } },
        orderBy: [{ item_id: "asc" }, { variant_id: "asc" }],
      });
      if (dto.items.some((line) => !orderItems.some((orderItem) => orderItem.id === line.id))) throw new BadRequestException("Baris retur tidak termasuk PO ini");
      const movements = await tx.stockMovement.findMany({
        where: { reference_type: "purchase_order", reference_id: id, movement_type: "purchase_in" },
        select: { quantity: true, unit_cost: true, inventory: { select: { item_id: true, variant_id: true } } },
      });
      const reason = dto.reason.trim();
      const returned: Array<{ id: string; quantity: string; unit_cost: string }> = [];

      for (const orderItem of orderItems) {
        const line = dto.items.find((l) => l.id === orderItem.id);
        if (!line) continue;
        const name = `${orderItem.item.name}${orderItem.variant ? ` · ${orderItem.variant.name}` : ""}`;
        const quantity = new Prisma.Decimal(String(line.quantity));
        const returnable = new Prisma.Decimal(orderItem.quantity_received).minus(orderItem.quantity_returned);
        if (quantity.greaterThan(returnable)) throw new BadRequestException(`Retur ${name} melebihi yang sudah diterima (${returnable.toString()})`);
        const inventory = await this.lockInventory(tx, order.outlet_id, orderItem.item_id, orderItem.variant_id);
        const onHand = new Prisma.Decimal(inventory.quantity_on_hand);
        if (quantity.greaterThan(onHand)) throw new BadRequestException(`Stok ${name} di outlet tinggal ${onHand.toString()} — tidak cukup untuk diretur`);

        // Nilai retur = harga rata-rata penerimaan baris ini (harga nota bisa berbeda per kiriman).
        const lineMoves = movements.filter((m) => m.inventory.item_id === orderItem.item_id && m.inventory.variant_id === orderItem.variant_id);
        const receivedQty = lineMoves.reduce((sum, m) => sum.plus(m.quantity), new Prisma.Decimal(0));
        const receivedValue = lineMoves.reduce((sum, m) => sum.plus(new Prisma.Decimal(m.quantity).times(m.unit_cost ?? orderItem.unit_cost)), new Prisma.Decimal(0));
        const unitCost = receivedQty.greaterThan(0) ? money(receivedValue.dividedBy(receivedQty)) : new Prisma.Decimal(orderItem.unit_cost);

        // HPP rata-rata tidak berubah: barang keluar dinilai dengan rata-rata yang sama.
        await tx.inventory.update({ where: { id: inventory.id }, data: { quantity_on_hand: onHand.minus(quantity) } });
        await tx.purchaseOrderItem.update({ where: { id: orderItem.id }, data: { quantity_returned: new Prisma.Decimal(orderItem.quantity_returned).plus(quantity) } });
        await tx.stockMovement.create({
          data: {
            inventory_id: inventory.id,
            movement_type: "return_out",
            quantity: quantity.negated(),
            unit_cost: unitCost,
            reference_type: "purchase_order",
            reference_id: id,
            notes: `${order.po_number} — ${reason}`.slice(0, 500),
            created_by: actor.userId,
          },
        });
        returned.push({ id: orderItem.id, quantity: quantity.toString(), unit_cost: unitCost.toString() });
      }

      const items = await tx.purchaseOrderItem.findMany({ where: { purchase_order_id: id } });
      const total = await this.computeTotal(tx, id, items, order.status === "received");
      await tx.purchaseOrder.update({ where: { id }, data: { total_amount: total } });
      await writeAuditLog(tx, {
        businessId,
        userId: actor.userId,
        action: AUDIT_ACTIONS.RETURN_PURCHASE_ORDER,
        entityType: "purchase_order",
        entityId: id,
        oldValue: { total_amount: new Prisma.Decimal(order.total_amount).toString() },
        newValue: { total_amount: total.toString(), reason, items: returned },
        ip: actor.ip,
      });
      return this.getPurchaseOrderIn(tx, businessId, id);
    });
  }

  /** Uang kembali dari supplier untuk PO yang lebih bayar; dicatat sebagai pembayaran negatif. */
  async refundPurchaseOrder(businessId: string, actor: AuditActor, id: string, dto: RefundPurchaseOrderDto) {
    if (dto.to_drawer && dto.method !== "cash") throw new BadRequestException("Hanya uang tunai yang bisa dimasukkan ke laci.");
    const paidAt = await this.paymentInstant(businessId, dto.paid_on, !!dto.to_drawer);
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockPurchaseOrder(tx, businessId, id);
      const amount = new Prisma.Decimal(String(dto.amount));
      const paid = new Prisma.Decimal(order.amount_paid);
      const overpaid = paid.minus(order.total_amount);
      if (!overpaid.greaterThan(0)) throw new BadRequestException("PO ini tidak lebih bayar");
      if (amount.greaterThan(overpaid)) throw new BadRequestException(`Melebihi kelebihan bayar (Rp${overpaid.toFixed(0)})`);

      const payment = await tx.purchaseOrderPayment.create({
        data: {
          business_id: businessId,
          purchase_order_id: id,
          amount: amount.negated(),
          method: dto.method,
          paid_from_drawer: !!dto.to_drawer,
          notes: dto.notes?.trim() || null,
          paid_at: paidAt,
          created_by: actor.userId,
        },
      });
      await tx.purchaseOrder.update({ where: { id }, data: { amount_paid: paid.minus(amount) } });
      if (dto.to_drawer) {
        await this.cashdrawer.payPurchase(tx, {
          business_id: businessId,
          userId: actor.userId,
          purchase_payment_id: payment.id,
          outlet_id: order.outlet_id,
          amount,
          flow: "cash_in",
          label: await this.paymentLabel(tx, order),
        });
      }
      await writeAuditLog(tx, {
        businessId,
        userId: actor.userId,
        action: AUDIT_ACTIONS.REFUND_PURCHASE_ORDER,
        entityType: "purchase_order",
        entityId: id,
        oldValue: { amount_paid: paid.toString() },
        newValue: { payment_id: payment.id, amount: amount.toString(), method: dto.method, to_drawer: !!dto.to_drawer, paid_at: paidAt.toISOString(), amount_paid: paid.minus(amount).toString() },
        ip: actor.ip,
      });
      return this.getPurchaseOrderIn(tx, businessId, id);
    });
  }

  // ----------------------------------------------- penerimaan oleh kasir

  /** PO yang ditunggu, tanpa harga beli — untuk kasir/staf ber-izin terima barang. */
  async listIncoming(businessId: string, outletId?: string) {
    return this.prisma.purchaseOrder.findMany({
      where: { business_id: businessId, status: { in: ["ordered", "partially_received"] }, ...(outletId ? { outlet_id: outletId } : {}) },
      select: {
        id: true,
        po_number: true,
        status: true,
        created_at: true,
        ordered_at: true,
        notes: true,
        outlet: { select: { id: true, name: true } },
        supplier: { select: { id: true, name: true } },
        items: {
          select: {
            id: true,
            item_id: true,
            variant_id: true,
            quantity_ordered: true,
            quantity_received: true,
            item: { select: { id: true, name: true, unit: { select: { symbol: true } } } },
            variant: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ ordered_at: "asc" }, { created_at: "asc" }],
    });
  }

  // ------------------------------------------------------ laporan utang

  /**
   * Utang supplier per outlet: umur utang per hari ini, rincian per supplier &
   * PO, serta pembayaran pada rentang tanggal (waktu usaha).
   */
  async payables(businessId: string, query: { outlet_id: string; from?: string; to?: string }) {
    await this.assertOutlet(businessId, query.outlet_id);
    const timeZone = await this.businessTimeZone(businessId);
    const today = zonedParts(new Date(), timeZone).date;
    const from = query.from?.slice(0, 10) ?? today;
    const to = query.to?.slice(0, 10) ?? today;
    const start = zonedDayStart(from, timeZone);
    const end = zonedDayStart(addDays(to, 1), timeZone);

    const orders = await this.prisma.purchaseOrder.findMany({
      where: { business_id: businessId, outlet_id: query.outlet_id, status: { in: ["ordered", "partially_received", "received"] } },
      select: { id: true, po_number: true, status: true, total_amount: true, amount_paid: true, due_date: true, ordered_at: true, created_at: true, supplier: { select: { id: true, name: true } } },
    });
    const unpaid = orders
      .map((o) => ({ ...o, outstanding: new Prisma.Decimal(o.total_amount).minus(o.amount_paid) }))
      .filter((o) => o.outstanding.greaterThan(0));

    type Bucket = "no_due" | "not_due" | "overdue_1_30" | "overdue_31_60" | "overdue_60";
    const bucketOf = (due: Date | null): { bucket: Bucket; days_overdue: number } => {
      if (!due) return { bucket: "no_due", days_overdue: 0 };
      const days = Math.round((dateOnly(today).getTime() - dateOnly(due.toISOString().slice(0, 10)).getTime()) / 86_400_000);
      if (days <= 0) return { bucket: "not_due", days_overdue: 0 };
      return { bucket: days <= 30 ? "overdue_1_30" : days <= 60 ? "overdue_31_60" : "overdue_60", days_overdue: days };
    };
    const buckets: Record<Bucket, Prisma.Decimal> = {
      no_due: new Prisma.Decimal(0),
      not_due: new Prisma.Decimal(0),
      overdue_1_30: new Prisma.Decimal(0),
      overdue_31_60: new Prisma.Decimal(0),
      overdue_60: new Prisma.Decimal(0),
    };
    const suppliers = new Map<string, { supplier_id: string | null; name: string; debt: Prisma.Decimal; overdue: Prisma.Decimal; count: number }>();
    const rows = unpaid
      .map((o) => {
        const { bucket, days_overdue } = bucketOf(o.due_date);
        buckets[bucket] = buckets[bucket].plus(o.outstanding);
        const key = o.supplier?.id ?? "";
        const entry = suppliers.get(key) ?? { supplier_id: o.supplier?.id ?? null, name: o.supplier?.name ?? "Tanpa supplier", debt: new Prisma.Decimal(0), overdue: new Prisma.Decimal(0), count: 0 };
        entry.debt = entry.debt.plus(o.outstanding);
        if (days_overdue > 0) entry.overdue = entry.overdue.plus(o.outstanding);
        entry.count += 1;
        suppliers.set(key, entry);
        return {
          id: o.id,
          po_number: o.po_number,
          status: o.status,
          supplier: o.supplier,
          ordered_at: (o.ordered_at ?? o.created_at).toISOString(),
          due_date: o.due_date?.toISOString().slice(0, 10) ?? null,
          total_amount: new Prisma.Decimal(o.total_amount).toFixed(2),
          amount_paid: new Prisma.Decimal(o.amount_paid).toFixed(2),
          outstanding: o.outstanding.toFixed(2),
          bucket,
          days_overdue,
        };
      })
      .sort((a, b) => b.days_overdue - a.days_overdue || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));

    const payments = await this.prisma.purchaseOrderPayment.findMany({
      where: { business_id: businessId, deleted_at: null, paid_at: { gte: start, lt: end }, purchase_order: { outlet_id: query.outlet_id } },
      select: { amount: true, method: true, paid_from_drawer: true },
    });
    const byMethod = new Map<string, { method: string; total: Prisma.Decimal; count: number }>();
    let paidTotal = new Prisma.Decimal(0);
    let refundTotal = new Prisma.Decimal(0);
    for (const p of payments) {
      const amount = new Prisma.Decimal(p.amount);
      if (amount.isNegative()) {
        refundTotal = refundTotal.plus(amount.abs());
        continue;
      }
      paidTotal = paidTotal.plus(amount);
      const method = p.paid_from_drawer ? "drawer" : p.method;
      const entry = byMethod.get(method) ?? { method, total: new Prisma.Decimal(0), count: 0 };
      entry.total = entry.total.plus(amount);
      entry.count += 1;
      byMethod.set(method, entry);
    }
    const purchased = orders
      .filter((o) => {
        const at = o.ordered_at ?? o.created_at;
        return at >= start && at < end;
      })
      .reduce((sum, o) => sum.plus(o.total_amount), new Prisma.Decimal(0));

    const total = Object.values(buckets).reduce((sum, v) => sum.plus(v), new Prisma.Decimal(0));
    return {
      as_of: today,
      range: { from, to },
      total: total.toFixed(2),
      overdue: buckets.overdue_1_30.plus(buckets.overdue_31_60).plus(buckets.overdue_60).toFixed(2),
      buckets: Object.fromEntries(Object.entries(buckets).map(([k, v]) => [k, v.toFixed(2)])) as Record<Bucket, string>,
      suppliers: [...suppliers.values()]
        .sort((a, b) => b.debt.comparedTo(a.debt))
        .map((s) => ({ ...s, debt: s.debt.toFixed(2), overdue: s.overdue.toFixed(2) })),
      orders: rows,
      period: {
        purchased: purchased.toFixed(2),
        paid: paidTotal.toFixed(2),
        refunded: refundTotal.toFixed(2),
        payment_count: payments.length,
        by_method: [...byMethod.values()].map((m) => ({ ...m, total: m.total.toFixed(2) })),
      },
    };
  }

  async payablesCsv(businessId: string, query: { outlet_id: string; from?: string; to?: string }) {
    const report = await this.payables(businessId, query);
    const BUCKET_LABEL = { no_due: "Tanpa jatuh tempo", not_due: "Belum jatuh tempo", overdue_1_30: "Lewat 1-30 hari", overdue_31_60: "Lewat 31-60 hari", overdue_60: "Lewat >60 hari" };
    return toCsv(
      report.orders.map((o) => ({
        no_po: o.po_number,
        supplier: o.supplier?.name ?? "Tanpa supplier",
        tanggal_pesan: o.ordered_at.slice(0, 10),
        jatuh_tempo: o.due_date ?? "",
        tagihan: o.total_amount,
        dibayar: o.amount_paid,
        sisa: o.outstanding,
        umur: BUCKET_LABEL[o.bucket],
        hari_lewat: o.days_overdue,
      })),
    );
  }

  // ----------------------------------------------------------------- helpers

  private async businessTimeZone(businessId: string) {
    const business = await this.prisma.business.findFirst({ where: { id: businessId }, select: { timezone: true } });
    return resolveTimeZone(business?.timezone);
  }

  /**
   * Waktu pembayaran: hari ini = sekarang; tanggal lampau = pukul 12.00 waktu
   * usaha di tanggal itu. Tidak boleh tanggal depan; ambil dari laci hanya hari ini.
   */
  private async paymentInstant(businessId: string, paidOn: string | undefined, fromDrawer: boolean) {
    if (!paidOn) return new Date();
    const timeZone = await this.businessTimeZone(businessId);
    const today = zonedParts(new Date(), timeZone).date;
    const day = paidOn.slice(0, 10);
    if (day > today) throw new BadRequestException("Tanggal pembayaran tidak boleh setelah hari ini.");
    if (day === today) return new Date();
    if (fromDrawer) throw new BadRequestException("Pembayaran dari laci hanya bisa dicatat untuk hari ini.");
    return new Date(zonedDayStart(day, timeZone).getTime() + 12 * 60 * 60 * 1000);
  }

  private lineData(line: PurchaseOrderLineDto) {
    return {
      item_id: line.item_id,
      variant_id: line.variant_id ?? null,
      quantity_ordered: new Prisma.Decimal(String(line.quantity_ordered)),
      unit_cost: new Prisma.Decimal(String(line.unit_cost)),
    };
  }

  private orderSnapshot(order: {
    outlet_id: string;
    supplier_id: string | null;
    due_date: Date | null;
    notes: string | null;
    total_amount: Prisma.Decimal;
    items: Array<{ item_id: string; variant_id: string | null; quantity_ordered: Prisma.Decimal; unit_cost: Prisma.Decimal }>;
  }) {
    return {
      outlet_id: order.outlet_id,
      supplier_id: order.supplier_id,
      due_date: order.due_date?.toISOString().slice(0, 10) ?? null,
      notes: order.notes,
      total_amount: order.total_amount.toString(),
      items: order.items.map((line) => ({
        item_id: line.item_id,
        variant_id: line.variant_id,
        quantity_ordered: line.quantity_ordered.toString(),
        unit_cost: line.unit_cost.toString(),
      })),
    };
  }

  /**
   * Total tagihan PO = nilai barang yang sudah diterima (harga per penerimaan)
   * + sisa yang masih ditunggu × harga baris. `closed` = sisa tidak dihitung.
   */
  private async computeTotal(
    tx: Prisma.TransactionClient,
    id: string,
    items: Array<{ item_id: string; variant_id: string | null; quantity_ordered: Prisma.Decimal; quantity_received: Prisma.Decimal; unit_cost: Prisma.Decimal }>,
    closed: boolean,
  ) {
    const movements = await tx.stockMovement.findMany({
      // Retur (return_out) berjumlah negatif → mengurangi nilai yang diterima.
      where: { reference_type: "purchase_order", reference_id: id, movement_type: { in: ["purchase_in", "return_out"] } },
      select: { quantity: true, unit_cost: true, inventory: { select: { item_id: true, variant_id: true } } },
    });
    let total = new Prisma.Decimal(0);
    for (const line of items) {
      const lineCost = new Prisma.Decimal(line.unit_cost);
      const received = movements
        .filter((m) => m.inventory.item_id === line.item_id && m.inventory.variant_id === line.variant_id)
        .reduce((sum, m) => sum.plus(new Prisma.Decimal(m.quantity).times(m.unit_cost ?? lineCost)), new Prisma.Decimal(0));
      const remaining = Prisma.Decimal.max(0, new Prisma.Decimal(line.quantity_ordered).minus(line.quantity_received));
      total = total.plus(received);
      if (!closed) total = total.plus(remaining.times(lineCost));
    }
    return money(total);
  }

  private async paymentLabel(tx: Prisma.TransactionClient, order: LockedOrder) {
    if (!order.supplier_id) return order.po_number;
    const supplier = await tx.supplier.findFirst({ where: { id: order.supplier_id }, select: { name: true } });
    return supplier ? `${order.po_number} · ${supplier.name}` : order.po_number;
  }

  private async getPurchaseOrderIn(tx: Prisma.TransactionClient, businessId: string, id: string) {
    return tx.purchaseOrder.findFirstOrThrow({ where: { id, business_id: businessId }, include: ORDER_INCLUDE });
  }

  private async catalogCost(tx: Prisma.TransactionClient, businessId: string, itemId: string, variantId: string | null) {
    const item = await tx.item.findFirst({ where: { id: itemId, business_id: businessId }, select: { cost_price: true } });
    const variant = variantId ? await tx.itemVariant.findFirst({ where: { id: variantId, item_id: itemId }, select: { cost_adjustment: true } }) : null;
    return new Prisma.Decimal(item?.cost_price ?? 0).plus(variant?.cost_adjustment ?? 0);
  }

  private async getSupplier(businessId: string, id: string) {
    const supplier = await this.prisma.supplier.findFirst({ where: { id, business_id: businessId, deleted_at: null } });
    if (!supplier) throw new NotFoundException("Supplier tidak ditemukan");
    return supplier;
  }

  private async assertOutlet(businessId: string, outletId: string) {
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outletId, business_id: businessId, deleted_at: null } });
    if (!outlet) throw new NotFoundException("Outlet tidak ditemukan");
    return outlet;
  }

  private async assertOrderItems(businessId: string, targets: Array<{ itemId: string; variantId?: string | null }>) {
    const ids = [...new Set(targets.map((target) => target.itemId))];
    const items = await this.prisma.item.findMany({ where: { id: { in: ids }, business_id: businessId, deleted_at: null }, select: { id: true, track_stock: true } });
    if (items.length !== ids.length || items.some((item) => !item.track_stock)) throw new BadRequestException("Semua item PO harus aktif, milik bisnis ini, dan melacak stok");
    for (const target of targets) {
      const variants = await this.prisma.itemVariant.findMany({ where: { item_id: target.itemId, deleted_at: null, is_active: true }, select: { id: true } });
      if (target.variantId && !variants.some((variant) => variant.id === target.variantId)) throw new NotFoundException("Varian PO tidak ditemukan");
      if (!target.variantId && variants.length > 0) throw new BadRequestException(`Varian wajib dipilih untuk item ${target.itemId}`);
    }
  }

  private async lockPurchaseOrder(tx: Prisma.TransactionClient, businessId: string, id: string) {
    const rows = await tx.$queryRaw<LockedOrder[]>`
      SELECT id, status, outlet_id, po_number, supplier_id, total_amount, amount_paid
      FROM purchase_orders WHERE id = ${id} AND business_id = ${businessId} FOR UPDATE
    `;
    if (!rows[0]) throw new NotFoundException("Purchase order tidak ditemukan");
    return rows[0];
  }

  private async lockInventory(tx: Prisma.TransactionClient, outletId: string, itemId: string, variantId: string | null) {
    const rows = await tx.$queryRaw<LockedInventory[]>`
      SELECT id, quantity_on_hand, avg_cost FROM inventory WHERE outlet_id = ${outletId} AND item_id = ${itemId} AND variant_id IS NOT DISTINCT FROM ${variantId} FOR UPDATE
    `;
    if (!rows[0]) throw new NotFoundException(`Stok item ${itemId} belum terdaftar di outlet`);
    return rows[0];
  }
}
