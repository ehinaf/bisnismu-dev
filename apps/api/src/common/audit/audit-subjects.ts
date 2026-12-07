import type { PrismaService } from "../../prisma/prisma.service";

/** Data yang disentuh sebuah baris audit, dalam bentuk yang bisa dibaca & ditautkan. */
export interface AuditSubject {
  label: string;
  href: string | null;
  /** Nominal transaksi (void/batal) — string desimal. */
  amount?: string;
}

type Ref = { entity_type: string; entity_id: string | null };

export const auditSubjectKey = (entityType: string, entityId: string) => `${entityType}:${entityId}`;

/**
 * Nama + tautan untuk entitas di baris audit_logs, dicari sekaligus per jenis
 * (bukan per baris). Semua pencarian dibatasi ke usaha ini (aturan #3).
 * Kunci peta = `auditSubjectKey(entity_type, entity_id)`.
 */
export async function resolveAuditSubjects(
  prisma: PrismaService,
  business_id: string,
  logs: Ref[],
): Promise<Map<string, AuditSubject>> {
  const ids = new Map<string, Set<string>>();
  for (const log of logs) {
    if (!log.entity_id) continue;
    const set = ids.get(log.entity_type) ?? new Set<string>();
    set.add(log.entity_id);
    ids.set(log.entity_type, set);
  }
  const subjects = new Map<string, AuditSubject>();
  const tasks: Array<Promise<void>> = [];
  const add = <T extends { id: string }>(
    types: string[],
    load: (in_: string[]) => Promise<T[]>,
    subject: (row: T) => AuditSubject | null,
  ) => {
    const list = [...new Set(types.flatMap((t) => [...(ids.get(t) ?? [])]))];
    if (list.length === 0) return;
    tasks.push(
      load(list).then((rows) => {
        for (const row of rows) {
          const value = subject(row);
          if (!value) continue;
          for (const type of types) subjects.set(auditSubjectKey(type, row.id), value);
        }
      }),
    );
  };
  const withVariant = (item: { name: string }, variant: { name: string } | null) =>
    variant ? `${item.name} · ${variant.name}` : item.name;

  add(
    ["transaction"],
    (in_) =>
      prisma.transaction.findMany({
        where: { id: { in: in_ }, business_id },
        select: { id: true, transaction_number: true, total: true },
      }),
    (t) => ({ label: t.transaction_number, href: `/receipt/${t.id}`, amount: t.total.toFixed(2) }),
  );
  add(
    ["invoice"],
    (in_) =>
      prisma.invoice.findMany({
        where: { id: { in: in_ }, business_id },
        select: { id: true, invoice_number: true, bill_to_name: true },
      }),
    (i) => ({ label: `${i.invoice_number} · ${i.bill_to_name}`, href: `/invoices/${i.id}` }),
  );
  // outlet_item_price memakai id produk sebagai entity_id.
  add(
    ["item", "outlet_item_price"],
    (in_) => prisma.item.findMany({ where: { id: { in: in_ }, business_id }, select: { id: true, name: true } }),
    (r) => (r.name ? { label: r.name, href: "/catalog" } : null),
  );
  add(
    ["item_variant"],
    (in_) =>
      prisma.itemVariant.findMany({
        where: { id: { in: in_ }, item: { business_id } },
        select: { id: true, name: true, item: { select: { name: true } } },
      }),
    (v) => ({ label: withVariant(v.item, v), href: "/catalog" }),
  );
  add(
    ["user"],
    (in_) => prisma.user.findMany({ where: { id: { in: in_ }, business_id }, select: { id: true, name: true } }),
    (r) => (r.name ? { label: r.name, href: "/settings#pengguna" } : null),
  );
  add(
    ["customer"],
    (in_) => prisma.customer.findMany({ where: { id: { in: in_ }, business_id }, select: { id: true, name: true } }),
    (c) => ({ label: c.name ?? "Pelanggan", href: `/customers/${c.id}` }),
  );
  add(
    ["purchase_order"],
    (in_) =>
      prisma.purchaseOrder.findMany({ where: { id: { in: in_ }, business_id }, select: { id: true, po_number: true } }),
    (o) => ({ label: o.po_number, href: `/purchases/${o.id}` }),
  );
  add(
    ["stock_transfer"],
    (in_) =>
      prisma.stockTransfer.findMany({
        where: { id: { in: in_ }, business_id },
        select: { id: true, transfer_number: true },
      }),
    (t) => ({ label: t.transfer_number, href: "/stock/transfers" }),
  );
  add(
    ["stock_opname"],
    (in_) =>
      prisma.stockOpname.findMany({
        where: { id: { in: in_ }, outlet: { business_id } },
        select: { id: true, opname_number: true },
      }),
    (o) => ({ label: o.opname_number, href: `/stock/opname/${o.id}` }),
  );
  add(
    ["inventory"],
    (in_) =>
      prisma.inventory.findMany({
        where: { id: { in: in_ }, outlet: { business_id } },
        select: {
          id: true,
          item: { select: { name: true } },
          variant: { select: { name: true } },
          outlet: { select: { name: true } },
        },
      }),
    (row) => ({ label: `${withVariant(row.item, row.variant)} (${row.outlet.name})`, href: "/stock" }),
  );
  add(
    ["booking"],
    (in_) =>
      prisma.booking.findMany({ where: { id: { in: in_ }, business_id }, select: { id: true, booking_number: true } }),
    (b) => ({ label: b.booking_number, href: "/bookings" }),
  );
  add(
    ["voucher"],
    (in_) => prisma.voucher.findMany({ where: { id: { in: in_ }, business_id }, select: { id: true, code: true } }),
    (v) => ({ label: v.code, href: "/promotions" }),
  );
  add(
    ["discount"],
    (in_) => prisma.discount.findMany({ where: { id: { in: in_ }, business_id }, select: { id: true, name: true } }),
    (r) => (r.name ? { label: r.name, href: "/promotions" } : null),
  );
  add(
    ["outlet"],
    (in_) => prisma.outlet.findMany({ where: { id: { in: in_ }, business_id }, select: { id: true, name: true } }),
    (r) => (r.name ? { label: r.name, href: "/settings#outlet" } : null),
  );
  add(
    ["tax"],
    (in_) => prisma.tax.findMany({ where: { id: { in: in_ }, business_id }, select: { id: true, name: true } }),
    (r) => (r.name ? { label: r.name, href: "/settings#pajak" } : null),
  );
  add(
    ["payment_channel"],
    (in_) =>
      prisma.paymentChannel.findMany({ where: { id: { in: in_ }, business_id }, select: { id: true, name: true } }),
    (r) => (r.name ? { label: r.name, href: "/settings#pembayaran" } : null),
  );
  add(
    ["expense"],
    (in_) =>
      prisma.expense.findMany({ where: { id: { in: in_ }, business_id }, select: { id: true, description: true } }),
    (e) => (e.description ? { label: e.description, href: "/expenses" } : null),
  );
  add(
    ["modifier_group"],
    (in_) =>
      prisma.modifierGroup.findMany({ where: { id: { in: in_ }, business_id }, select: { id: true, name: true } }),
    (r) => (r.name ? { label: r.name, href: "/catalog/modifiers" } : null),
  );
  add(
    ["modifier"],
    (in_) =>
      prisma.modifier.findMany({
        where: { id: { in: in_ }, modifier_group: { business_id } },
        select: { id: true, name: true, modifier_group: { select: { name: true } } },
      }),
    (m) => ({ label: `${m.modifier_group.name} · ${m.name}`, href: "/catalog/modifiers" }),
  );
  add(
    ["price_tier"],
    (in_) =>
      prisma.priceTier.findMany({
        where: { id: { in: in_ }, item: { business_id } },
        select: { id: true, item: { select: { name: true } } },
      }),
    (t) => ({ label: t.item.name, href: "/catalog" }),
  );
  add(
    ["cash_drawer_session"],
    (in_) =>
      prisma.cashDrawerSession.findMany({
        where: { id: { in: in_ }, outlet: { business_id } },
        select: { id: true, outlet: { select: { name: true } } },
      }),
    (s) => ({ label: `Laci ${s.outlet.name}`, href: "/cashdrawer" }),
  );

  await Promise.all(tasks);
  return subjects;
}
