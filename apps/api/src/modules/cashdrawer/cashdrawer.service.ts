import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@bisnismu/db";
import { AUDIT_ACTIONS, writeAuditLog } from "../../common/audit/audit-log";
import { COUNTED_STATUSES } from "../../common/utils/transaction-status";
import { PrismaService } from "../../prisma/prisma.service";
import { OpenCashDrawerDto } from "./dto/open-cash-drawer.dto";
import { CloseCashDrawerDto } from "./dto/close-cash-drawer.dto";
import { CreateMovementDto } from "./dto/create-movement.dto";

export interface ExpenseCashEntry {
  business_id: string;
  userId: string;
  expense_id: string;
  /** Keterangan singkat untuk daftar kas masuk/keluar. */
  label: string;
}

export interface InstallmentCashEntry {
  business_id: string;
  userId: string;
  receivable_payment_id: string;
  /** Keterangan singkat untuk daftar kas masuk/keluar, mis. "Pelanggan · INV-…". */
  label: string;
}

export interface PurchaseCashEntry {
  business_id: string;
  userId: string;
  purchase_payment_id: string;
  /** Keterangan singkat untuk daftar kas masuk/keluar, mis. "PO-… · Supplier". */
  label: string;
}

@Injectable()
export class CashdrawerService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertOutletInBusiness(business_id: string, outlet_id: string) {
    const outlet = await this.prisma.outlet.findFirst({ where: { id: outlet_id, business_id, deleted_at: null } });
    if (!outlet) throw new NotFoundException("Outlet tidak ditemukan");
    return outlet;
  }

  // Kas masuk/keluar terbaru dulu, dengan nama pencatat; sesi dengan nama
  // pembuka/penutup — untuk halaman Kas & Laci.
  private static readonly SESSION_INCLUDE = {
    movements: {
      orderBy: { created_at: "desc" },
      include: { creator: { select: { id: true, name: true } } },
    },
    opener: { select: { id: true, name: true } },
    closer: { select: { id: true, name: true } },
  } satisfies Prisma.CashDrawerSessionInclude;

  async getCurrent(business_id: string, outlet_id: string) {
    await this.assertOutletInBusiness(business_id, outlet_id);
    const session = await this.prisma.cashDrawerSession.findFirst({
      where: { outlet_id, status: "open" },
      include: CashdrawerService.SESSION_INCLUDE,
    });
    if (!session) return null;
    return { ...session, summary: await this.summarize(this.prisma, session) };
  }

  async getOne(business_id: string, id: string) {
    const session = await this.prisma.cashDrawerSession.findFirst({
      where: { id, outlet: { business_id } },
      include: CashdrawerService.SESSION_INCLUDE,
    });
    if (!session) throw new NotFoundException("Sesi laci tidak ditemukan");
    return { ...session, summary: await this.summarize(this.prisma, session) };
  }

  history(business_id: string, outlet_id: string) {
    return this.prisma.cashDrawerSession.findMany({
      where: { outlet_id, outlet: { business_id } },
      orderBy: { opened_at: "desc" },
      take: 60,
      include: {
        opener: { select: { id: true, name: true } },
        closer: { select: { id: true, name: true } },
      },
    });
  }

  /**
   * Penjualan tunai bersih satu sesi = uang tunai yang diterima − kembalian yang diberikan.
   * payments.amount mencatat uang yang DISERAHKAN pelanggan (mis. 100.000 untuk
   * tagihan 85.000), dan kembalian selalu keluar dari laci — SalesService
   * menolak kembalian dari non-tunai/kasbon.
   * Refund tunai tercatat sebagai payment NEGATIF di transaksi refund shift ini,
   * jadi otomatis mengurangi (penjualan asli yang di-refund tetap dihitung).
   */
  private async cashSales(db: Prisma.TransactionClient | PrismaService, sessionId: string) {
    const cashTenderedAgg = await db.payment.aggregate({
      where: {
        is_receivable: false,
        // DP pesanan masuk laci saat diterima (Kas Masuk bertaut ke payment), bukan di sesi pelunasan.
        is_deposit: false,
        payment_channel: { channel_type: "cash" },
        transaction: { cash_drawer_session_id: sessionId, status: { in: COUNTED_STATUSES } },
      },
      _sum: { amount: true },
    });
    const changeGivenAgg = await db.transaction.aggregate({
      where: { cash_drawer_session_id: sessionId, status: { in: COUNTED_STATUSES } },
      _sum: { change_due: true },
    });
    return new Prisma.Decimal(cashTenderedAgg._sum.amount ?? 0).minus(
      new Prisma.Decimal(changeGivenAgg._sum.change_due ?? 0),
    );
  }

  private movementTotals(movements: Array<{ flow_type: string; amount: Prisma.Decimal }>) {
    const sum = (type: string) =>
      movements.filter((m) => m.flow_type === type).reduce((acc, m) => acc.plus(m.amount), new Prisma.Decimal(0));
    return { cashIn: sum("cash_in"), cashOut: sum("cash_out") };
  }

  /**
   * Ringkasan sesi (berjalan atau sudah ditutup): komponen saldo seharusnya —
   * rumus sama dengan close() — plus rincian penjualan per metode bayar.
   */
  private async summarize(
    db: PrismaService,
    session: { id: string; opening_balance: Prisma.Decimal; movements: Array<{ flow_type: string; amount: Prisma.Decimal }> },
  ) {
    const { cashIn, cashOut } = this.movementTotals(session.movements);
    const cashSales = await this.cashSales(db, session.id);
    const expected = new Prisma.Decimal(session.opening_balance).plus(cashIn).minus(cashOut).plus(cashSales);

    const where = { cash_drawer_session_id: session.id, status: { in: COUNTED_STATUSES } };
    const [sales, refunds, payments] = await Promise.all([
      db.transaction.aggregate({ where: { ...where, transaction_type: "sale" }, _sum: { total: true }, _count: true }),
      db.transaction.aggregate({ where: { ...where, transaction_type: "refund" }, _sum: { total: true }, _count: true }),
      // DP pesanan diterima di sesi lain (tercatat sebagai Kas Masuk di sesi itu).
      db.payment.findMany({
        where: { transaction: where, is_deposit: false },
        select: {
          amount: true,
          is_receivable: true,
          channel_name_snapshot: true,
          payment_channel: { select: { channel_type: true } },
        },
      }),
    ]);

    // Per metode: tunai dihitung bersih (setelah kembalian) supaya cocok dengan laci.
    const byMethod = new Map<string, { name: string; channel_type: string; total: Prisma.Decimal; count: number }>();
    for (const p of payments) {
      const type = p.is_receivable ? "receivable" : (p.payment_channel?.channel_type ?? "other");
      const name = p.is_receivable ? "Kasbon" : p.channel_name_snapshot;
      const key = `${type}:${name}`;
      const row = byMethod.get(key) ?? { name, channel_type: type, total: new Prisma.Decimal(0), count: 0 };
      row.total = row.total.plus(p.amount);
      row.count += 1;
      byMethod.set(key, row);
    }
    const cashRows = [...byMethod.values()].filter((r) => r.channel_type === "cash");
    if (cashRows.length > 0) {
      // Kembalian dikurangkan dari baris tunai pertama (umumnya hanya ada satu "Tunai").
      const change = new Prisma.Decimal(
        (await db.transaction.aggregate({ where, _sum: { change_due: true } }))._sum.change_due ?? 0,
      );
      cashRows[0].total = cashRows[0].total.minus(change);
    }

    const money = (d: Prisma.Decimal) => d.toFixed(2);
    return {
      opening_balance: money(new Prisma.Decimal(session.opening_balance)),
      cash_sales: money(cashSales),
      cash_in: money(cashIn),
      cash_out: money(cashOut),
      expected_balance: money(expected),
      sale_count: sales._count,
      sales_total: money(new Prisma.Decimal(sales._sum.total ?? 0)),
      refund_count: refunds._count,
      refund_total: money(new Prisma.Decimal(refunds._sum.total ?? 0).abs()),
      by_method: [...byMethod.values()]
        .map((r) => ({ name: r.name, channel_type: r.channel_type, total: money(r.total), count: r.count }))
        .sort((a, b) => Number(b.total) - Number(a.total)),
    };
  }

  async open(business_id: string, userId: string, dto: OpenCashDrawerDto) {
    return this.prisma.$transaction(async (tx) => {
      // Kunci baris outlet: dua "buka laci" bersamaan di outlet yang sama tidak
      // boleh sama-sama lolos cek "belum ada laci terbuka" (hasilnya dua sesi open).
      const outlets = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM outlets
        WHERE id = ${dto.outlet_id} AND business_id = ${business_id} AND deleted_at IS NULL
        FOR NO KEY UPDATE
      `;
      if (outlets.length === 0) throw new NotFoundException("Outlet tidak ditemukan");

      const existing = await tx.cashDrawerSession.findFirst({
        where: { outlet_id: dto.outlet_id, status: "open" },
      });
      if (existing) throw new ConflictException("Sudah ada laci yang terbuka di outlet ini");

      return tx.cashDrawerSession.create({
        data: {
          outlet_id: dto.outlet_id,
          opened_by: userId,
          opening_balance: dto.opening_balance ?? 0,
        },
      });
    });
  }

  async close(business_id: string, userId: string, id: string, dto: CloseCashDrawerDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockSession(tx, business_id, id);
      const session = await tx.cashDrawerSession.findFirst({
        where: { id, outlet: { business_id } },
        include: { movements: true },
      });
      if (!session) throw new NotFoundException("Sesi laci tidak ditemukan");
      if (session.status !== "open") throw new BadRequestException("Sesi laci sudah ditutup");

      const { cashIn, cashOut } = this.movementTotals(session.movements);
      const cashSales = await this.cashSales(tx, id);

      const expectedBalance = new Prisma.Decimal(session.opening_balance).plus(cashIn).minus(cashOut).plus(cashSales);

      return tx.cashDrawerSession.update({
        where: { id },
        data: {
          status: "closed",
          closed_by: userId,
          closed_at: new Date(),
          closing_balance: dto.closing_balance,
          expected_balance: expectedBalance,
          notes: dto.notes,
        },
      });
    });
  }

  async addMovement(business_id: string, userId: string, sessionId: string, dto: CreateMovementDto, ip: string | null = null) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockSession(tx, business_id, sessionId);
      const session = await tx.cashDrawerSession.findFirst({
        where: { id: sessionId, outlet: { business_id } },
      });
      if (!session) throw new NotFoundException("Sesi laci tidak ditemukan");
      if (session.status !== "open") throw new BadRequestException("Laci sudah ditutup, tidak bisa mencatat kas masuk/keluar");

      const movement = await tx.cashDrawerMovement.create({
        data: {
          cash_drawer_session_id: sessionId,
          flow_type: dto.flow_type,
          amount: dto.amount,
          reason: dto.reason,
          created_by: userId,
        },
      });
      // Uang masuk/keluar tanpa dokumen pendukung = aksi sensitif (CLAUDE.md #7).
      await writeAuditLog(tx, {
        businessId: business_id,
        userId,
        action: AUDIT_ACTIONS.CASH_MOVEMENT,
        entityType: "cash_drawer_session",
        entityId: sessionId,
        newValue: { movement_id: movement.id, flow_type: dto.flow_type, amount: String(dto.amount), reason: dto.reason },
        ip,
      });
      return movement;
    });
  }

  /**
   * Kas keluar untuk pengeluaran yang dibayar dari laci shift terbuka. Dipanggil
   * di dalam transaksi pengeluaran: keduanya tersimpan atau keduanya batal.
   */
  async payExpense(tx: Prisma.TransactionClient, entry: ExpenseCashEntry & { outlet_id: string; amount: Prisma.Decimal }) {
    const candidate = await tx.cashDrawerSession.findFirst({
      where: { outlet_id: entry.outlet_id, status: "open", outlet: { business_id: entry.business_id } },
      select: { id: true },
    });
    const session = candidate && (await this.lockOpenSession(tx, entry.business_id, candidate.id));
    if (!session) {
      throw new BadRequestException(
        "Tidak ada laci terbuka di outlet ini. Buka shift dulu, atau hilangkan centang dibayar dari laci.",
      );
    }
    await this.createExpenseMovement(tx, session.id, entry, "cash_out", entry.amount, "Pengeluaran");
  }

  /**
   * Cicilan kasbon tunai masuk laci shift terbuka. Dipanggil di dalam transaksi
   * cicilan: keduanya tersimpan atau keduanya batal. FOR SHARE seperti penjualan:
   * tutup laci menunggu, sementara void/refund paralel tidak saling mengunci.
   */
  async receiveInstallment(
    tx: Prisma.TransactionClient,
    entry: InstallmentCashEntry & { outlet_id: string; amount: Prisma.Decimal },
  ) {
    const sessions = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT s.id FROM cash_drawer_sessions s
      JOIN outlets o ON o.id = s.outlet_id
      WHERE s.outlet_id = ${entry.outlet_id} AND o.business_id = ${entry.business_id} AND s.status = 'open'
      FOR SHARE OF s
    `;
    if (!sessions[0]) {
      throw new BadRequestException(
        "Tidak ada laci terbuka di outlet ini. Buka shift dulu, atau hilangkan centang masuk laci.",
      );
    }
    await tx.cashDrawerMovement.create({
      data: {
        cash_drawer_session_id: sessions[0].id,
        flow_type: "cash_in",
        amount: entry.amount,
        // Kolom reason VarChar(150).
        reason: `Cicilan kasbon: ${entry.label}`.slice(0, 150),
        created_by: entry.userId,
        receivable_payment_id: entry.receivable_payment_id,
      },
    });
  }

  /**
   * Cicilan dibatalkan: keluarkan lagi kasnya lewat baris Kas Keluar bila
   * shift-nya masih terbuka. Shift yang sudah ditutup tidak disentuh.
   * @returns true bila kas dikeluarkan dari laci.
   */
  async cancelInstallment(tx: Prisma.TransactionClient, entry: InstallmentCashEntry): Promise<boolean> {
    const original = await tx.cashDrawerMovement.findFirst({
      where: {
        receivable_payment_id: entry.receivable_payment_id,
        flow_type: "cash_in",
        cash_drawer_session: { outlet: { business_id: entry.business_id } },
      },
      select: { cash_drawer_session_id: true, amount: true },
    });
    if (!original) return false;
    // FOR SHARE, alasan sama dengan receiveInstallment.
    const open = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM cash_drawer_sessions
      WHERE id = ${original.cash_drawer_session_id} AND status = 'open'
      FOR SHARE
    `;
    if (!open[0]) return false;
    await tx.cashDrawerMovement.create({
      data: {
        cash_drawer_session_id: open[0].id,
        flow_type: "cash_out",
        amount: original.amount,
        reason: `Batal cicilan kasbon: ${entry.label}`.slice(0, 150),
        created_by: entry.userId,
        receivable_payment_id: entry.receivable_payment_id,
      },
    });
    return true;
  }

  /**
   * Samakan kas yang keluar dari laci dengan nominal pengeluaran (0 = dihapus)
   * lewat baris koreksi — catatan kas lama tidak pernah diubah atau dibuang.
   * Shift yang sudah ditutup tidak disentuh: saldonya sudah dihitung.
   */
  async correctExpense(tx: Prisma.TransactionClient, entry: ExpenseCashEntry & { target: Prisma.Decimal }) {
    const first = await tx.cashDrawerMovement.findFirst({
      where: { expense_id: entry.expense_id, cash_drawer_session: { outlet: { business_id: entry.business_id } } },
      select: { cash_drawer_session_id: true },
    });
    if (!first) return;
    const session = await this.lockOpenSession(tx, entry.business_id, first.cash_drawer_session_id);
    if (!session) return;

    // Dibaca setelah sesi dikunci supaya koreksi bersamaan tidak terhitung ganda.
    const movements = await tx.cashDrawerMovement.findMany({ where: { expense_id: entry.expense_id } });
    const { cashIn, cashOut } = this.movementTotals(movements);
    const delta = entry.target.minus(cashOut.minus(cashIn));
    if (delta.isZero()) return;
    await this.createExpenseMovement(
      tx,
      session.id,
      entry,
      delta.isPositive() ? "cash_out" : "cash_in",
      delta.abs(),
      entry.target.isZero() ? "Batal pengeluaran" : "Koreksi pengeluaran",
    );
  }

  /**
   * Kas keluar untuk pembayaran supplier dari laci shift terbuka di outlet PO.
   * Dipanggil di dalam transaksi pembayaran: keduanya tersimpan atau keduanya batal.
   */
  async payPurchase(
    tx: Prisma.TransactionClient,
    entry: PurchaseCashEntry & { outlet_id: string; amount: Prisma.Decimal; /** cash_in = uang kembali dari supplier. */ flow?: "cash_out" | "cash_in" },
  ) {
    const candidate = await tx.cashDrawerSession.findFirst({
      where: { outlet_id: entry.outlet_id, status: "open", outlet: { business_id: entry.business_id } },
      select: { id: true },
    });
    const session = candidate && (await this.lockOpenSession(tx, entry.business_id, candidate.id));
    if (!session) {
      throw new BadRequestException(
        "Tidak ada laci terbuka di outlet PO ini. Buka shift dulu, atau catat pembayaran tanpa mengambil dari laci.",
      );
    }
    await tx.cashDrawerMovement.create({
      data: {
        cash_drawer_session_id: session.id,
        flow_type: entry.flow ?? "cash_out",
        amount: entry.amount,
        reason: `${entry.flow === "cash_in" ? "Uang kembali dari supplier" : "Bayar supplier"}: ${entry.label}`.slice(0, 150),
        created_by: entry.userId,
        purchase_payment_id: entry.purchase_payment_id,
      },
    });
  }

  /**
   * Pembayaran supplier dibatalkan: kembalikan kas ke laci lewat baris Kas Masuk
   * bila shift-nya masih terbuka. Shift yang sudah ditutup tidak disentuh.
   * @returns true bila kas dikembalikan ke laci.
   */
  async refundPurchase(tx: Prisma.TransactionClient, entry: PurchaseCashEntry): Promise<boolean> {
    const first = await tx.cashDrawerMovement.findFirst({
      where: { purchase_payment_id: entry.purchase_payment_id, cash_drawer_session: { outlet: { business_id: entry.business_id } } },
      select: { cash_drawer_session_id: true },
    });
    if (!first) return false;
    const session = await this.lockOpenSession(tx, entry.business_id, first.cash_drawer_session_id);
    if (!session) return false;
    const movements = await tx.cashDrawerMovement.findMany({ where: { purchase_payment_id: entry.purchase_payment_id } });
    const { cashIn, cashOut } = this.movementTotals(movements);
    // Bayar (kas keluar) dibalik dengan kas masuk; uang kembali (kas masuk) dibalik dengan kas keluar.
    const net = cashOut.minus(cashIn);
    if (net.isZero()) return false;
    await tx.cashDrawerMovement.create({
      data: {
        cash_drawer_session_id: session.id,
        flow_type: net.isPositive() ? "cash_in" : "cash_out",
        amount: net.abs(),
        reason: `${net.isPositive() ? "Batal bayar supplier" : "Batal uang kembali supplier"}: ${entry.label}`.slice(0, 150),
        created_by: entry.userId,
        purchase_payment_id: entry.purchase_payment_id,
      },
    });
    return true;
  }

  /** Kunci sesi lalu pastikan masih terbuka; null bila sudah ditutup. */
  private async lockOpenSession(tx: Prisma.TransactionClient, business_id: string, sessionId: string) {
    await this.lockSession(tx, business_id, sessionId);
    return tx.cashDrawerSession.findFirst({
      where: { id: sessionId, status: "open", outlet: { business_id } },
      select: { id: true },
    });
  }

  private createExpenseMovement(
    tx: Prisma.TransactionClient,
    sessionId: string,
    entry: ExpenseCashEntry,
    flow_type: "cash_in" | "cash_out",
    amount: Prisma.Decimal,
    prefix: string,
  ) {
    return tx.cashDrawerMovement.create({
      data: {
        cash_drawer_session_id: sessionId,
        flow_type,
        amount,
        // Kolom reason VarChar(150).
        reason: `${prefix}: ${entry.label}`.slice(0, 150),
        created_by: entry.userId,
        expense_id: entry.expense_id,
      },
    });
  }

  /**
   * Kunci sesi laci (FOR NO KEY UPDATE) sampai transaksi commit: tutup laci
   * menunggu penjualan yang sedang berjalan (memegang FOR SHARE atas sesi ini,
   * lihat SalesService.lockOpenDrawerSession) selesai, dan tidak ada tutup ganda
   * atau kas masuk/keluar yang menyusul setelah saldo akhir dihitung.
   */
  private async lockSession(tx: Prisma.TransactionClient, business_id: string, sessionId: string) {
    await tx.$queryRaw`
      SELECT s.id FROM cash_drawer_sessions s
      JOIN outlets o ON o.id = s.outlet_id
      WHERE s.id = ${sessionId} AND o.business_id = ${business_id}
      FOR NO KEY UPDATE OF s
    `;
  }
}
