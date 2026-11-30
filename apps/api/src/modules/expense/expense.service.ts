import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { CashdrawerService } from "../cashdrawer/cashdrawer.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { CreateExpenseDto } from "./dto/create-expense.dto";
import { UpdateExpenseDto } from "./dto/update-expense.dto";
import { ExpenseQueryDto } from "./dto/expense-query.dto";

// Kolom DATE: "2026-10-23" → Date tengah malam UTC; Postgres menyimpan tanggal
// kalendernya apa adanya (Prisma menolak string tanggal tanpa jam untuk DateTime).
const toDate = (value?: string) => (value ? new Date(value) : undefined);

/** Keterangan kosong disimpan NULL; undefined = kolom tidak diubah. */
const toDescription = (value?: string) => (value === undefined ? undefined : value?.trim() || null);

const WITH_RELATIONS = {
  category: { select: { name: true } },
  creator: { select: { name: true } },
  cash_movements: {
    select: { flow_type: true, amount: true, cash_drawer_session: { select: { status: true } } },
  },
  _count: { select: { commission_entries: true } },
} satisfies Prisma.ExpenseInclude;

export type ExpenseRecord = Prisma.ExpenseGetPayload<{ include: typeof WITH_RELATIONS }>;

/**
 * Bentuk yang dikirim ke klien: path berkas nota diganti penanda, dan baris kas
 * laci diringkas jadi jumlah bersih yang keluar.
 */
export function toResponse({ receipt_url, cash_movements, _count, ...expense }: ExpenseRecord) {
  const net = cash_movements.reduce(
    (sum, m) => (m.flow_type === "cash_out" ? sum.plus(m.amount) : sum.minus(m.amount)),
    new Prisma.Decimal(0),
  );
  return {
    ...expense,
    has_receipt: !!receipt_url,
    // Pembayaran komisi: nominal & outletnya terikat pada catatan komisi.
    is_commission: _count.commission_entries > 0,
    // Koreksi selalu masuk ke shift asal, jadi status baris pertama mewakili semuanya.
    drawer: cash_movements.length
      ? { amount: net.toFixed(2), shift_open: cash_movements[0].cash_drawer_session.status === "open" }
      : null,
  };
}

/** Isi catatan untuk audit_logs; nama kategori disalin supaya log terbaca walau kategori diganti nama. */
export const snapshot = (e: ExpenseRecord) => ({
  outlet_id: e.outlet_id,
  category_id: e.category_id,
  category_name: e.category?.name ?? null,
  amount: e.amount.toFixed(2),
  expense_date: e.expense_date.toISOString().slice(0, 10),
  description: e.description,
  receipt_url: e.receipt_url ?? null,
});

const cashLabel = (e: ExpenseRecord) => e.description || e.category?.name || "tanpa keterangan";

const COMMISSION_LOCKED = "Pengeluaran ini berasal dari pembayaran komisi — nominal dan outletnya tidak bisa diubah atau dihapus.";

@Injectable()
export class ExpenseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cashdrawer: CashdrawerService,
  ) {}

  async list(business_id: string, query: ExpenseQueryDto) {
    const expenseDate =
      query.from || query.to
        ? { ...(query.from ? { gte: new Date(query.from) } : {}), ...(query.to ? { lte: new Date(query.to) } : {}) }
        : undefined;

    const expenses = await this.prisma.expense.findMany({
      where: {
        business_id,
        deleted_at: null,
        ...(query.outlet_id ? { outlet_id: query.outlet_id } : {}),
        ...(expenseDate ? { expense_date: expenseDate } : {}),
      },
      include: WITH_RELATIONS,
      orderBy: { expense_date: "desc" },
    });
    return expenses.map(toResponse);
  }

  async getOne(business_id: string, id: string) {
    return toResponse(await this.findRecord(business_id, id));
  }

  /** Baris lengkap (termasuk path nota) milik bisnis ini dan belum dihapus. */
  async findRecord(business_id: string, id: string, db: Prisma.TransactionClient = this.prisma) {
    const expense = await db.expense.findFirst({
      where: { id, business_id, deleted_at: null },
      include: WITH_RELATIONS,
    });
    if (!expense) throw new NotFoundException("Pengeluaran tidak ditemukan");
    return expense;
  }

  /** outlet & kategori dari body harus milik bisnis ini (aturan multi-tenant). */
  private async assertRefs(
    business_id: string,
    dto: { outlet_id?: string; category_id?: string | null },
    db: Prisma.TransactionClient = this.prisma,
  ) {
    if (dto.outlet_id) {
      const outlet = await db.outlet.findFirst({ where: { id: dto.outlet_id, business_id, deleted_at: null } });
      if (!outlet) throw new NotFoundException("Outlet tidak ditemukan");
    }
    if (dto.category_id) {
      const category = await db.expenseCategory.findFirst({ where: { id: dto.category_id, business_id } });
      if (!category) throw new NotFoundException("Kategori pengeluaran tidak ditemukan");
    }
  }

  async create(business_id: string, userId: string, dto: CreateExpenseDto) {
    return this.prisma.$transaction((tx) => this.createInTransaction(tx, business_id, userId, dto));
  }

  /** Dipakai juga modul lain (komisi) supaya pengeluaran & kas laci ikut atomik dengan aksinya. */
  async createInTransaction(
    tx: Prisma.TransactionClient,
    business_id: string,
    userId: string,
    dto: Omit<CreateExpenseDto, "amount"> & { amount: number | Prisma.Decimal },
  ) {
    const { paid_from_drawer, ...fields } = dto;
    const { outlet_id } = fields;
    if (paid_from_drawer && !outlet_id) throw new BadRequestException("Pilih outlet untuk pembayaran dari laci.");

    await this.assertRefs(business_id, fields, tx);
    const expense = await tx.expense.create({
      // Nominal dari JSON lewat string → Decimal, tidak pernah disimpan sebagai float.
      data: {
        ...fields,
        description: toDescription(fields.description),
        amount: new Prisma.Decimal(String(fields.amount)),
        expense_date: toDate(fields.expense_date),
        business_id,
        created_by: userId,
      },
      include: WITH_RELATIONS,
    });
    if (!paid_from_drawer || !outlet_id) return toResponse(expense);

    await this.cashdrawer.payExpense(tx, {
      business_id,
      outlet_id,
      userId,
      expense_id: expense.id,
      amount: expense.amount,
      label: cashLabel(expense),
    });
    return toResponse(await this.findRecord(business_id, expense.id, tx));
  }

  update(business_id: string, id: string, dto: UpdateExpenseDto, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.findRecord(business_id, id, tx);
      if (
        before._count.commission_entries > 0 &&
        ((dto.amount !== undefined && !before.amount.equals(String(dto.amount))) ||
          (dto.outlet_id !== undefined && dto.outlet_id !== before.outlet_id))
      ) {
        throw new BadRequestException(COMMISSION_LOCKED);
      }
      await this.assertRefs(business_id, dto, tx);
      let expense = await tx.expense.update({
        where: { id, deleted_at: null },
        data: {
          ...dto,
          description: toDescription(dto.description),
          amount: dto.amount === undefined ? undefined : new Prisma.Decimal(String(dto.amount)),
          expense_date: toDate(dto.expense_date),
        },
        include: WITH_RELATIONS,
      });
      if (!expense.amount.equals(before.amount) && before.cash_movements.length > 0) {
        await this.cashdrawer.correctExpense(tx, {
          business_id,
          userId: actor.userId,
          expense_id: id,
          target: expense.amount,
          label: cashLabel(expense),
        });
        expense = await this.findRecord(business_id, id, tx);
      }
      const oldValue = snapshot(before);
      const newValue = snapshot(expense);
      // Simpan tanpa perubahan tidak perlu jejak.
      if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
        await writeAuditLog(tx, {
          businessId: business_id,
          userId: actor.userId,
          action: AUDIT_ACTIONS.UPDATE_EXPENSE,
          entityType: "expense",
          entityId: id,
          oldValue,
          newValue,
          ip: actor.ip,
        });
      }
      return toResponse(expense);
    });
  }

  softDelete(business_id: string, id: string, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.findRecord(business_id, id, tx);
      if (before._count.commission_entries > 0) throw new BadRequestException(COMMISSION_LOCKED);
      return this.removeInTransaction(tx, business_id, id, actor);
    });
  }

  /**
   * Soft delete di dalam transaksi pemanggil, termasuk mengembalikan uang laci bila
   * shift-nya masih buka. Dipakai juga saat pembayaran komisi dibatalkan — pemanggil
   * itu yang melepas tautan komisinya lebih dulu.
   */
  async removeInTransaction(tx: Prisma.TransactionClient, business_id: string, id: string, actor: AuditActor) {
    const before = await this.findRecord(business_id, id, tx);
    // Syarat deleted_at null: dua penghapusan bersamaan hanya menghasilkan satu jejak.
    const { count } = await tx.expense.updateMany({
      where: { id, business_id, deleted_at: null },
      data: { deleted_at: new Date() },
    });
    if (count === 0) throw new NotFoundException("Pengeluaran tidak ditemukan");
    if (before.cash_movements.length > 0) {
      await this.cashdrawer.correctExpense(tx, {
        business_id,
        userId: actor.userId,
        expense_id: id,
        target: new Prisma.Decimal(0),
        label: cashLabel(before),
      });
    }
    await writeAuditLog(tx, {
      businessId: business_id,
      userId: actor.userId,
      action: AUDIT_ACTIONS.DELETE_EXPENSE,
      entityType: "expense",
      entityId: id,
      oldValue: snapshot(before),
      ip: actor.ip,
    });
    return { id };
  }
}
