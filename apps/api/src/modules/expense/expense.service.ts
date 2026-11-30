import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { CreateExpenseDto } from "./dto/create-expense.dto";
import { UpdateExpenseDto } from "./dto/update-expense.dto";
import { ExpenseQueryDto } from "./dto/expense-query.dto";

// Kolom DATE: "2026-10-23" → Date tengah malam UTC; Postgres menyimpan tanggal
// kalendernya apa adanya (Prisma menolak string tanggal tanpa jam untuk DateTime).
const toDate = (value?: string) => (value ? new Date(value) : undefined);

/** Keterangan kosong disimpan NULL; undefined = kolom tidak diubah. */
const toDescription = (value?: string) => (value === undefined ? undefined : value?.trim() || null);

const WITH_NAMES = { category: { select: { name: true } }, creator: { select: { name: true } } } as const;

type ExpenseWithNames = Prisma.ExpenseGetPayload<{ include: typeof WITH_NAMES }>;

/** Isi catatan untuk audit_logs; nama kategori disalin supaya log terbaca walau kategori diganti nama. */
const snapshot = (e: ExpenseWithNames) => ({
  outlet_id: e.outlet_id,
  category_id: e.category_id,
  category_name: e.category?.name ?? null,
  amount: e.amount.toFixed(2),
  expense_date: e.expense_date.toISOString().slice(0, 10),
  description: e.description,
});

@Injectable()
export class ExpenseService {
  constructor(private readonly prisma: PrismaService) {}

  list(business_id: string, query: ExpenseQueryDto) {
    const expenseDate =
      query.from || query.to
        ? { ...(query.from ? { gte: new Date(query.from) } : {}), ...(query.to ? { lte: new Date(query.to) } : {}) }
        : undefined;

    return this.prisma.expense.findMany({
      where: {
        business_id,
        deleted_at: null,
        ...(query.outlet_id ? { outlet_id: query.outlet_id } : {}),
        ...(expenseDate ? { expense_date: expenseDate } : {}),
      },
      include: WITH_NAMES,
      orderBy: { expense_date: "desc" },
    });
  }

  async getOne(business_id: string, id: string, db: Prisma.TransactionClient = this.prisma) {
    const expense = await db.expense.findFirst({
      where: { id, business_id, deleted_at: null },
      include: WITH_NAMES,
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
    await this.assertRefs(business_id, dto);
    return this.prisma.expense.create({
      // Nominal dari JSON lewat string → Decimal, tidak pernah disimpan sebagai float.
      data: {
        ...dto,
        description: toDescription(dto.description),
        amount: new Prisma.Decimal(String(dto.amount)),
        expense_date: toDate(dto.expense_date),
        business_id,
        created_by: userId,
      },
      include: WITH_NAMES,
    });
  }

  update(business_id: string, id: string, dto: UpdateExpenseDto, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.getOne(business_id, id, tx);
      await this.assertRefs(business_id, dto, tx);
      const expense = await tx.expense.update({
        where: { id, deleted_at: null },
        data: {
          ...dto,
          description: toDescription(dto.description),
          amount: dto.amount === undefined ? undefined : new Prisma.Decimal(String(dto.amount)),
          expense_date: toDate(dto.expense_date),
        },
        include: WITH_NAMES,
      });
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
      return expense;
    });
  }

  softDelete(business_id: string, id: string, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.getOne(business_id, id, tx);
      // Syarat deleted_at null: dua penghapusan bersamaan hanya menghasilkan satu jejak.
      const { count } = await tx.expense.updateMany({
        where: { id, business_id, deleted_at: null },
        data: { deleted_at: new Date() },
      });
      if (count === 0) throw new NotFoundException("Pengeluaran tidak ditemukan");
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
    });
  }
}
