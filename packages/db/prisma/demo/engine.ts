// Simulator data demo: menjalankan ±45 hari operasional di memori (aturan sama dengan
// SalesService dkk.: stok, HPP rata-rata, kasbon, poin, komisi, laci kas), lalu
// menulis semuanya dalam SATU prisma.$transaction per toko.
import { randomUUID } from "node:crypto";
import * as argon2 from "argon2";
import { Prisma, PrismaClient } from "../../generated/prisma/client";
import type { Amount, BusinessSpec, CartSpec, InvoiceSpec, ItemSpec } from "./types";

export const HISTORY_DAYS = 45;
const TZ_OFFSET_HOURS = 7; // Asia/Jakarta, tanpa DST
const OPEN_MINUTE = 8 * 60;
const CLOSE_MINUTE = 20 * 60;

const D = (value: Amount | Prisma.Decimal) => new Prisma.Decimal(value);
const ZERO = D(0);
const money = (value: Prisma.Decimal) => value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
const sum = (values: Prisma.Decimal[]) => values.reduce((total, v) => total.plus(v), ZERO);

type Row = Record<string, any>;

interface Stock {
  row: Row;
  qty: Prisma.Decimal;
  avg: Prisma.Decimal;
}

interface Sale {
  tx: Row;
  lines: { row: Row; spec: ItemSpec; commissions: Row[] }[];
  payments: Row[];
  movements: { stock: Stock; qty: Prisma.Decimal }[];
  customer: CustomerState | null;
  earned: number;
}

interface CustomerState {
  row: Row;
  points: number;
  spent: Prisma.Decimal;
  visits: number;
  debt: Prisma.Decimal;
}

export async function seedBusiness(prisma: PrismaClient, spec: BusinessSpec): Promise<void> {
  const existing = await prisma.business.findFirst({ where: { name: spec.name, deleted_at: null } });
  if (existing) {
    console.log(`Dilewati: "${spec.name}" sudah ada (id=${existing.id}).`);
    return;
  }
  const taken = await prisma.user.findFirst({ where: { email: { in: spec.users.map((u) => u.email) }, deleted_at: null } });
  if (taken) throw new Error(`Email ${taken.email} sudah dipakai — login memakai email, jadi harus unik.`);

  // ── Acak deterministik (data sama tiap dijalankan, tanggal mengikuti hari ini) ──
  let state = spec.seed >>> 0;
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  const chance = (p: number) => rand() < p;
  const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)];
  const weighted = <T extends { weight: number }>(list: T[]): T => {
    let point = rand() * list.reduce((total, e) => total + e.weight, 0);
    return list.find((e) => (point -= e.weight) < 0) ?? list[list.length - 1];
  };
  const need = <T>(map: Map<string, T>, key: string): T => {
    const value = map.get(key);
    if (value === undefined) throw new Error(`[${spec.name}] kunci tidak dikenal: ${key}`);
    return value;
  };

  // ── Waktu ──
  const now = new Date();
  const todayLocal = new Date(now.getTime() + TZ_OFFSET_HOURS * 3600_000).toISOString().slice(0, 10);
  const dayDate = (daysAgo: number) => {
    const d = new Date(`${todayLocal}T00:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() - daysAgo);
    return d;
  };
  const ymd = (daysAgo: number) => dayDate(daysAgo).toISOString().slice(0, 10);
  const at = (daysAgo: number, minuteOfDay: number) =>
    new Date(dayDate(daysAgo).getTime() + (minuteOfDay - TZ_OFFSET_HOURS * 60) * 60_000);
  const plus = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);
  const notFuture = (date: Date) => (date > now ? now : date);
  const docNumber = (prefix: string, daysAgo: number) =>
    `${prefix}-${ymd(daysAgo).replace(/-/g, "")}-${randomUUID().slice(0, 8).toUpperCase()}`;
  const START = HISTORY_DAYS + 1;
  const feature = { bookings: true, commission: true, kasbon: true, loyalty: true, preorders: false, tables: false, ...spec.features };

  // ── Penampung baris (urutan insert diatur di akhir) ──
  const t: Record<string, Row[]> = {};
  const add = (table: string, data: Row): Row => {
    const row = data;
    (t[table] ??= []).push(row);
    return row;
  };
  const withId = (table: string, data: Row): Row => add(table, { id: randomUUID(), ...data });

  const businessId = randomUUID();
  const audit = (userId: string, action: string, entityType: string, entityId: string, when: Date, newValue: object, oldValue?: object) =>
    withId("auditLog", {
      business_id: businessId, user_id: userId, action, entity_type: entityType, entity_id: entityId,
      old_value: oldValue, new_value: newValue, created_at: when,
    });

  // ── Master: outlet, user, kanal bayar, pajak ──
  const outlets = new Map<string, Row>();
  for (const o of spec.outlets) {
    const row = withId("outlet", { business_id: businessId, name: o.name, address: o.address, phone: o.phone, created_at: at(START + 5, 540) });
    outlets.set(o.key, row);
    for (const device of o.devices) {
      withId("device", { outlet_id: row.id, device_type: device.type, name: device.name, config: device.config ?? {} });
    }
  }

  // Meja dine-in; status akhir (terisi oleh open bill hari ini) diatur setelah simulasi.
  const tables = new Map<string, { row: Row; capacity: number; usable: boolean }[]>();
  for (const tb of feature.tables ? spec.tables ?? [] : []) {
    const row = withId("diningTable", {
      outlet_id: need(outlets, tb.outlet).id, name: tb.name, area: tb.area, capacity: tb.capacity, status: tb.status ?? "available",
    });
    tables.set(tb.outlet, [...(tables.get(tb.outlet) ?? []), { row, capacity: tb.capacity, usable: !tb.status }]);
  }
  const occupied = new Set<string>();
  /** Meja untuk keranjang dine-in (null bila outlet tanpa meja / semua terisi untuk open bill). */
  const seat = (cart: CartSpec, outletKey: string, open = false) => {
    if (cart.orderType !== "dine_in") return {};
    const free = (tables.get(outletKey) ?? []).filter((x) => x.usable && !(open && occupied.has(x.row.id)));
    if (!free.length) return null;
    const table = pick(free);
    if (open) occupied.add(table.row.id);
    return { table: table.row, guests: int(1, Math.min(table.capacity, 4)) };
  };

  const users = new Map<string, Row>();
  const owner = () => users.get(spec.users.find((u) => u.role === "owner")!.key)!;
  for (const u of spec.users) {
    const row = withId("user", {
      business_id: businessId, name: u.name, email: u.email, phone: u.phone, role: u.role,
      password_hash: await argon2.hash(u.password, { type: argon2.argon2id }),
      pin_code: u.pin ? await argon2.hash(u.pin, { type: argon2.argon2id }) : null,
      created_at: at(START + 5, 560),
    });
    users.set(u.key, row);
    for (const key of u.outlets) add("userOutlet", { user_id: row.id, outlet_id: need(outlets, key).id });
    for (const permission_key of u.permissions ?? []) add("userPermission", { user_id: row.id, permission_key });
  }
  for (const u of spec.users) {
    const row = need(users, u.key);
    if (row.id === owner().id) continue;
    audit(owner().id, "create_user", "user", row.id, at(START + 5, 565), { name: u.name, email: u.email, role: u.role });
    if (u.pin) audit(owner().id, "set_pin", "user", row.id, at(START + 5, 570), { pin_set: true });
  }
  const staffOf = (outletKey: string, role: string) =>
    spec.users.filter((u) => u.role === role && u.outlets.includes(outletKey)).map((u) => need(users, u.key));
  const technicians = (outletKey: string) =>
    spec.users.filter((u) => u.technician && u.outlets.includes(outletKey)).map((u) => need(users, u.key));
  const managerOf = (outletKey: string) => staffOf(outletKey, "manager")[0] ?? owner();

  const channels = spec.channels.map((c, index) => ({
    ...c,
    row: withId("paymentChannel", {
      business_id: businessId, name: c.name, channel_type: c.type, fee_percentage: D(c.feePct ?? 0),
      fee_fixed: D(c.feeFixed ?? 0), account_info: c.account ?? {}, sort_order: index + 1,
    }),
  }));
  const cashChannel = channels.find((c) => c.type === "cash")!;

  const taxes = spec.taxes.map((tax) => ({
    ...tax,
    row: withId("tax", { business_id: businessId, name: tax.name, rate: D(tax.rate), tax_kind: tax.kind ?? "tax", is_active: tax.active }),
  }));

  add("loyaltyProgram", {
    business_id: businessId, points_per_amount: D(spec.loyalty.pointsPerAmount),
    point_value: D(spec.loyalty.pointValue), min_redeem_points: spec.loyalty.minRedeem,
  });

  // ── Katalog ──
  const categories = new Map<string, Row>();
  spec.categories.forEach((c, index) => {
    categories.set(c.key, withId("category", {
      business_id: businessId, name: c.name, sort_order: index + 1,
      parent_id: c.parent ? need(categories, c.parent).id : null,
    }));
  });
  const units = new Map<string, Row>(spec.units.map((u) => [u.key, withId("unit", {
    business_id: businessId, name: u.name, symbol: u.symbol, allow_decimal: u.decimal ?? false,
  })]));

  const itemSpecs = new Map<string, ItemSpec>(spec.items.map((i) => [i.key, i]));
  const dupes = spec.items.map((i) => i.key).filter((key, index, all) => all.indexOf(key) !== index);
  if (dupes.length) throw new Error(`[${spec.name}] kunci item ganda: ${dupes.join(", ")}`);
  const items = new Map<string, Row>();
  const variants = new Map<string, Row>(); // "item:varian"
  const price = new Map<string, Prisma.Decimal>(); // base_price yang berlaku saat disimulasikan
  // Sama dengan form produk: item resep stoknya dari bahan, tidak punya stok sendiri.
  const tracked = (i: ItemSpec) => ((i.type ?? "product") === "product" || i.type === "ingredient") && !i.recipe;

  for (const i of spec.items) {
    const row = withId("item", {
      business_id: businessId, category_id: need(categories, i.category).id, unit_id: need(units, i.unit).id,
      sku: i.sku, barcode: i.barcode ?? null, name: i.name, description: i.description ?? null,
      item_type: i.type ?? "product", pricing_type: i.pricing ?? "fixed", base_price: D(i.price), cost_price: D(i.cost),
      track_stock: tracked(i), use_recipe: !!i.recipe, duration_minutes: i.durationMinutes ?? null,
      commission_type: i.commission?.[0] ?? null, commission_value: D(i.commission?.[1] ?? 0), created_at: at(START + 4, 600),
    });
    items.set(i.key, row);
    price.set(i.key, D(spec.priceChanges.find((c) => c.item === i.key)?.oldPrice ?? i.price));
    for (const v of i.variants ?? []) {
      variants.set(`${i.key}:${v.key}`, withId("itemVariant", {
        item_id: row.id, name: v.name, sku_suffix: v.suffix, price_adjustment: D(v.price ?? 0), cost_adjustment: D(v.cost ?? 0),
      }));
    }
  }
  const variantId = (item: string, variant?: string | null) => (variant ? need(variants, `${item}:${variant}`).id : null);

  for (const i of spec.items) {
    const row = need(items, i.key);
    for (const [ingredient, quantity] of i.recipe ?? []) {
      withId("recipe", { item_id: row.id, ingredient_item_id: need(items, ingredient).id, quantity_used: D(quantity) });
    }
    for (const [component, quantity, variant] of i.bundle ?? []) {
      withId("bundleComponent", {
        bundle_item_id: row.id, component_item_id: need(items, component).id,
        component_variant_id: variantId(component, variant), quantity: D(quantity),
      });
    }
    for (const [variant, min, max, tierPrice] of i.tiers ?? []) {
      withId("priceTier", {
        item_id: row.id, variant_id: variantId(i.key, variant), min_qty: D(min),
        max_qty: max === null ? null : D(max), price: D(tierPrice),
      });
    }
    for (const o of spec.outlets) {
      add("outletItem", { outlet_id: need(outlets, o.key).id, item_id: row.id, is_available: !i.unavailableAt?.includes(o.key) });
    }
  }

  const modifiers = new Map<string, { row: Row; ingredient?: [string, Amount] }>();
  for (const g of spec.modifierGroups) {
    const group = withId("modifierGroup", {
      business_id: businessId, name: g.name, selection_type: g.selection, is_required: g.required ?? false,
      min_select: g.min ?? (g.required ? 1 : 0), max_select: g.max,
    });
    for (const m of g.modifiers) {
      modifiers.set(m.key, {
        ingredient: m.ingredient,
        row: withId("modifier", {
          modifier_group_id: group.id, name: m.name, price_adjustment: D(m.price),
          ingredient_item_id: m.ingredient ? need(items, m.ingredient[0]).id : null,
          ingredient_qty: m.ingredient ? D(m.ingredient[1]) : null,
        }),
      });
    }
    for (const key of g.items) add("itemModifierGroup", { item_id: need(items, key).id, modifier_group_id: group.id });
  }

  const outletPrices = new Map<string, Prisma.Decimal>();
  for (const p of spec.outletPrices) {
    outletPrices.set(`${p.outlet}|${p.item}|${p.variant}`, D(p.price));
    add("outletItemPrice", {
      outlet_id: need(outlets, p.outlet).id, item_id: need(items, p.item).id,
      variant_id: variantId(p.item, p.variant), price: D(p.price),
    });
  }

  // ── Inventory ──
  const stocks = new Map<string, Stock>(); // "outlet|item|varian"
  const stockKey = (outlet: string, item: string, variant?: string | null) => `${outlet}|${item}|${variant ?? ""}`;
  const movement = (stock: Stock, type: string, quantity: Prisma.Decimal, userId: string, when: Date, extra: Row = {}) => {
    quantity = quantity.toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP); // skala kolom stok
    stock.qty = stock.qty.plus(quantity);
    if (stock.qty.isNegative()) {
      const key = [...stocks].find(([, s]) => s === stock)?.[0];
      throw new Error(`[${spec.name}] stok minus: ${key} (${type} ${quantity.toString()}) — tambah stok awal di spec`);
    }
    withId("stockMovement", { inventory_id: stock.row.id, movement_type: type, quantity, created_by: userId, created_at: when, ...extra });
  };
  for (const i of spec.items.filter(tracked)) {
    const targets = i.variants?.map((v) => v.key) ?? [null];
    for (const o of spec.outlets) {
      for (const variant of targets) {
        const key = variant ? `${o.key}:${variant}` : o.key;
        // Barang ber-stok yang tidak pernah distok di outlet ini tidak punya baris stok di sana.
        if (i.stock && !i.stock[key] && Object.keys(i.stock).length) continue;
        const [qty, reorder] = i.stock?.[key] ?? [0, 0];
        const adjustment = i.variants?.find((v) => v.key === variant)?.cost ?? 0;
        const cost = D(i.cost).plus(adjustment);
        const row = withId("inventory", {
          outlet_id: need(outlets, o.key).id, item_id: need(items, i.key).id, variant_id: variantId(i.key, variant),
          reorder_level: D(reorder), updated_at: now,
        });
        const stock: Stock = { row, qty: ZERO, avg: cost };
        stocks.set(stockKey(o.key, i.key, variant), stock);
        if (D(qty).greaterThan(0)) {
          movement(stock, "adjustment", D(qty), owner().id, at(START + 2, 600), { unit_cost: cost, reference_type: "manual", notes: "Stok awal" });
        }
      }
    }
  }
  /** Barang masuk: HPP rata-rata bergerak (sama dengan penerimaan PO). */
  const receive = (stock: Stock, quantity: Prisma.Decimal, unitCost: Prisma.Decimal, type: string, userId: string, when: Date, extra: Row) => {
    stock.avg = stock.qty.greaterThan(0)
      ? money(stock.qty.times(stock.avg).plus(quantity.times(unitCost)).dividedBy(stock.qty.plus(quantity)))
      : unitCost;
    movement(stock, type, quantity, userId, when, { unit_cost: unitCost, ...extra });
  };

  // ── Pelanggan ──
  const customers: CustomerState[] = spec.customers.map((c) => ({
    row: withId("customer", {
      business_id: businessId, name: c.name, phone: c.phone, address: c.address, email: c.email ?? null,
      birthday: c.birthday ? new Date(`${c.birthday}T00:00:00.000Z`) : null,
      credit_limit: D(c.creditLimit ?? 0), notes: c.notes ?? null, created_at: at(START + 3, 600 + int(0, 500)),
    }),
    points: 0, spent: ZERO, visits: 0, debt: ZERO,
  }));
  const invoicedCustomers = new Set((spec.invoices ?? []).map((i) => i.customer));
  for (const name of invoicedCustomers) {
    if (!spec.customers.some((c) => c.name === name)) throw new Error(`[${spec.name}] pelanggan faktur tidak dikenal: ${name}`);
  }

  // ── Promo & voucher ──
  const discounts = spec.discounts.map((d, index) => {
    const conditions: Row = {};
    if (d.categories) conditions.category_ids = d.categories.map((k) => need(categories, k).id);
    if (d.items) conditions.item_ids = d.items.map((k) => need(items, k).id);
    if (d.minAmount) conditions.min_amount = d.minAmount;
    if (d.daysOfWeek) conditions.days_of_week = d.daysOfWeek;
    const row = withId("discount", {
      business_id: businessId, name: d.name, discount_type: d.type, value: D(d.value), scope: d.scope, conditions,
      start_date: at(d.startDaysAgo, 0), end_date: d.endDaysAgo === undefined ? null : at(d.endDaysAgo, 1439),
      is_active: d.active, created_at: at(START + 1, 600 + index),
    });
    audit(owner().id, "create_discount", "discount", row.id, row.created_at, { name: d.name, value: String(d.value) });
    return { spec: d, row, conditions };
  });
  const vouchers = spec.vouchers.map((v) => {
    const row = withId("voucher", {
      business_id: businessId, code: v.code, discount_type: v.type, value: D(v.value), min_purchase: D(v.minPurchase),
      max_discount: v.maxDiscount ? D(v.maxDiscount) : null, usage_limit: v.usageLimit ?? null, usage_count: 0,
      per_customer_limit: v.perCustomer, start_date: at(v.startDaysAgo, 0), end_date: at(-v.endInDays, 1439), is_active: v.active,
    });
    audit(owner().id, "create_voucher", "voucher", row.id, at(START + 1, 700), { code: v.code, value: String(v.value) });
    return { spec: v, row, usedBy: new Map<string, number>() };
  });

  // ── Nomor struk (document_counters, reset harian per outlet) ──
  const counters = new Map<string, Row>();
  const receiptNumber = (outletId: string, daysAgo: number, docType: "transaction" | "refund") => {
    const key = `${outletId}|${docType}|${daysAgo}`;
    let counter = counters.get(key);
    if (!counter) {
      counter = add("documentCounter", { business_id: businessId, outlet_id: outletId, doc_type: docType, period: dayDate(daysAgo), last_number: 0 });
      counters.set(key, counter);
    }
    counter.last_number += 1;
    const short = outletId.replace(/-/g, "").slice(0, 6).toUpperCase();
    return `${docType === "refund" ? "RFD" : "INV"}-${short}-${ymd(daysAgo).replace(/-/g, "")}-${String(counter.last_number).padStart(4, "0")}`;
  };

  const sales: Sale[] = [];
  const failedCarts = new Map<string, number>(); // keranjang batal karena stok tidak cukup
  const commissionEntries: Row[] = [];
  const expenseCategories = new Map<string, Row>();
  const expenseCategory = (name: string) => {
    let row = expenseCategories.get(name);
    if (!row) expenseCategories.set(name, (row = withId("expenseCategory", { business_id: businessId, name })));
    return row;
  };
  spec.expenseCategories.forEach(expenseCategory);

  // ── Penyusunan keranjang & checkout ──
  /** checkStock=false untuk pesanan: stok baru dipotong saat pesanan diselesaikan. */
  function buildLines(cart: CartSpec, outletKey: string, checkStock = true) {
    const lines: Row[] = [];
    const demand = new Map<Stock, Prisma.Decimal>();
    for (const l of cart.lines) {
      if (l.chance !== undefined && !chance(l.chance)) continue;
      const item = need(itemSpecs, l.item);
      if (item.unavailableAt?.includes(outletKey)) return null;
      const variant = l.variant ?? (l.variants ? pick(l.variants) : undefined);
      const quantity = Array.isArray(l.qty)
        ? l.step ? D(int(Math.round(l.qty[0] / l.step), Math.round(l.qty[1] / l.step))).times(D(String(l.step))) : D(int(l.qty[0], l.qty[1]))
        : D(l.qty);
      const variantSpec = item.variants?.find((v) => v.key === variant);
      const chosen = (l.modifiers ?? []).flatMap((options) => {
        const key = pick(options);
        return key ? [need(modifiers, key)] : [];
      });

      // Urutan harga sama dengan SalesService: open → tier → override outlet → base + varian.
      let unitPrice: Prisma.Decimal;
      if (item.pricing === "open") {
        const [min, max] = l.openPrice!;
        unitPrice = D(int(min / 5000, max / 5000) * 5000);
      } else {
        const tier = (item.tiers ?? [])
          .filter(([v, min, max]) => (v ?? undefined) === variant && quantity.gte(D(min)) && (max === null || quantity.lte(D(max))))
          .sort((a, b) => D(b[1]).comparedTo(D(a[1])))[0];
        if (tier) unitPrice = D(tier[3]);
        else if (variant) unitPrice = outletPrices.get(`${outletKey}|${l.item}|${variant}`) ?? price.get(l.item)!.plus(variantSpec?.price ?? 0);
        else unitPrice = price.get(l.item)!;
      }
      unitPrice = unitPrice.plus(sum(chosen.map((m) => m.row.price_adjustment)));

      const at_ = (key: string, v?: string | null) => stocks.get(stockKey(outletKey, key, v));
      if (tracked(item) && !item.recipe && !at_(l.item, variant)) return null;
      const own = tracked(item) && !item.recipe ? at_(l.item, variant)! : null;
      const unitCost = own && own.avg.greaterThan(0) ? own.avg : D(item.cost).plus(variantSpec?.cost ?? 0);

      const deductions: { stock: Stock; qty: Prisma.Decimal; type: string }[] = [];
      if (item.type === "bundle") {
        for (const [component, qty, componentVariant] of item.bundle ?? []) {
          if (!tracked(need(itemSpecs, component))) continue;
          const stock = at_(component, componentVariant);
          if (!stock) return null;
          deductions.push({ stock, qty: D(qty).times(quantity), type: "sale_out" });
        }
      } else if (item.recipe) {
        for (const [ingredient, qty] of item.recipe) {
          const stock = at_(ingredient);
          if (!stock) return null;
          deductions.push({ stock, qty: D(qty).times(quantity), type: "recipe_out" });
        }
      } else if (own) {
        deductions.push({ stock: own, qty: quantity, type: "sale_out" });
      }
      for (const m of chosen) {
        if (m.ingredient) {
          const stock = at_(m.ingredient[0]);
          if (!stock) return null;
          deductions.push({ stock, qty: D(m.ingredient[1]).times(quantity), type: "recipe_out" });
        }
      }
      for (const d of deductions) {
        d.qty = d.qty.toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
        const total = (demand.get(d.stock) ?? ZERO).plus(d.qty);
        if (checkStock && total.greaterThan(d.stock.qty)) return null; // stok tidak cukup → keranjang batal
        demand.set(d.stock, total);
      }

      lines.push({
        key: l.item, variant, item, quantity, unitPrice, unitCost, subtotal: money(unitPrice.times(quantity)),
        modifiers: chosen, deductions, notes: l.notes ?? null,
      });
    }
    return lines.length ? lines : null;
  }

  /** Diskon otomatis yang berlaku pada waktu & hari itu (sama dengan priceCheckout tanpa voucher). */
  function autoDiscounts(lines: Row[], subtotal: Prisma.Decimal, when: Date, daysAgo: number) {
    const dayOfWeek = dayDate(daysAgo).getUTCDay();
    const rows: Row[] = [];
    let remaining = subtotal;
    for (const d of discounts) {
      const c = d.conditions;
      if (!d.spec.active || d.row.start_date > when || (d.row.end_date && d.row.end_date < when)) continue;
      if (c.days_of_week && !c.days_of_week.includes(dayOfWeek)) continue;
      let eligible = subtotal;
      if (d.spec.scope === "category") {
        eligible = sum(lines.filter((l) => c.category_ids.includes(need(items, l.key).category_id)).map((l) => l.subtotal));
      } else if (d.spec.scope === "specific_items") {
        eligible = sum(lines.filter((l) => c.item_ids.includes(need(items, l.key).id)).map((l) => l.subtotal));
      } else if (d.spec.scope === "min_purchase") {
        eligible = subtotal.gte(c.min_amount) ? subtotal : ZERO;
      }
      eligible = Prisma.Decimal.min(eligible, remaining);
      if (eligible.lte(0)) continue;
      const amount = Prisma.Decimal.min(
        money(d.spec.type === "percentage" ? eligible.times(d.row.value).dividedBy(100) : Prisma.Decimal.min(d.row.value, eligible)),
        remaining,
      );
      rows.push({ discount_id: d.row.id, discount_name_snapshot: d.spec.name, amount_applied: amount });
      remaining = remaining.minus(amount);
    }
    return { rows, remaining };
  }

  /** Pajak, biaya layanan, ongkir, dan pembulatan (business_settings.rounding = nearest_100). */
  function finishTotals(remaining: Prisma.Decimal, deliveryFee: Prisma.Decimal) {
    const taxRows = taxes.filter((x) => x.active).map((x) => ({
      kind: x.kind ?? "tax",
      row: { tax_id: x.row.id, tax_name_snapshot: x.name, rate_snapshot: x.row.rate, amount: money(remaining.times(x.row.rate).dividedBy(100)) },
    }));
    const taxTotal = sum(taxRows.filter((x) => x.kind === "tax").map((x) => x.row.amount));
    const serviceTotal = sum(taxRows.filter((x) => x.kind === "service_charge").map((x) => x.row.amount));
    const raw = remaining.plus(taxTotal).plus(serviceTotal).plus(deliveryFee);
    const total = raw.dividedBy(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).times(100);
    return { taxRows, taxTotal, serviceTotal, raw, total };
  }

  /** Kasbon (piutang pelanggan); sebagian kasbon lama sudah dicicil / dilunasi. */
  function recordKasbon(customer: CustomerState, transactionId: string, kasbon: Prisma.Decimal, daysAgo: number, cashier: Row, when: Date) {
    const receivable = withId("customerReceivable", {
      business_id: businessId, customer_id: customer.row.id, transaction_id: transactionId, amount: kasbon, amount_paid: ZERO,
      status: "outstanding", due_date: (spec.kasbonDueDays ?? 14) > 0 ? dayDate(daysAgo - (spec.kasbonDueDays ?? 14)) : null,
      notes: null, created_at: when,
    });
    customer.debt = customer.debt.plus(kasbon);
    if (invoicedCustomers.has(customer.row.name)) return; // dilunasi lewat faktur
    if (daysAgo > 6 && chance(0.7)) {
      const full = chance(0.55);
      const paid = full ? kasbon : D(Math.max(1000, Math.floor(kasbon.dividedBy(2).toNumber() / 1000) * 1000));
      const paidDays = daysAgo - int(2, Math.min(daysAgo - 1, 10));
      withId("receivablePayment", {
        receivable_id: receivable.id, amount: paid, payment_method: pick(["cash", "bank_transfer"]),
        received_by: cashier.id, paid_at: at(paidDays, int(600, 1100)), notes: full ? "Pelunasan" : "Cicilan pertama",
      });
      receivable.amount_paid = paid;
      receivable.status = paid.gte(kasbon) ? "paid" : "partially_paid";
      customer.debt = customer.debt.minus(paid);
    }
  }

  interface CheckoutOptions {
    open?: boolean;
    customer?: CustomerState | null;
    kasbon?: boolean;
    voucher?: boolean;
    redeem?: boolean;
    notes?: string;
    table?: Row;
    guests?: number;
  }

  function checkout(outletKey: string, daysAgo: number, when: Date, cart: CartSpec, drawer: Row, cashier: Row, opts: CheckoutOptions): Sale | null {
    const lines = buildLines(cart, outletKey);
    if (!lines) return null;
    const outlet = need(outlets, outletKey);
    const customer = opts.customer ?? null;
    const subtotal = sum(lines.map((l) => l.subtotal));
    const totalCost = money(sum(lines.map((l) => l.unitCost.times(l.quantity))));

    // Promo otomatis (open bill baru dipotong saat ditutup).
    const promo = opts.open ? { rows: [] as Row[], remaining: subtotal } : autoDiscounts(lines, subtotal, when, daysAgo);
    const discountRows = promo.rows;
    let remaining = promo.remaining;

    let voucher: { v: (typeof vouchers)[number]; amount: Prisma.Decimal } | null = null;
    if (opts.voucher && customer) {
      const v = vouchers.find((e) =>
        e.spec.active && e.row.start_date <= when && e.row.end_date >= when && subtotal.gte(e.spec.minPurchase) &&
        (e.row.usage_limit === null || e.row.usage_count < e.row.usage_limit) &&
        (e.usedBy.get(customer.row.id) ?? 0) < e.spec.perCustomer);
      if (v) {
        let amount = v.spec.type === "percentage" ? remaining.times(v.row.value).dividedBy(100) : D(v.row.value);
        if (v.row.max_discount) amount = Prisma.Decimal.min(amount, v.row.max_discount);
        amount = money(Prisma.Decimal.min(amount, remaining));
        voucher = { v, amount };
        remaining = remaining.minus(amount);
      }
    }

    let redeemed = 0;
    let redeemValue = ZERO;
    if (feature.loyalty && opts.redeem && customer && customer.points >= spec.loyalty.minRedeem) {
      const value = D(spec.loyalty.minRedeem).times(D(spec.loyalty.pointValue));
      if (value.lte(remaining)) {
        redeemed = spec.loyalty.minRedeem;
        redeemValue = value;
        remaining = remaining.minus(value);
      }
    }

    const discountTotal = subtotal.minus(remaining);
    const deliveryFee = cart.orderType === "delivery" && !opts.open ? D(7000) : ZERO;
    const { taxRows, taxTotal, serviceTotal, raw, total } = finishTotals(remaining, deliveryFee);

    // Pembayaran
    const paymentPlan: { channel: (typeof channels)[number]; amount: Prisma.Decimal; receivable: boolean }[] = [];
    let kasbon = ZERO;
    if (!opts.open) {
      const eligible = opts.kasbon && customer && D(customer.row.credit_limit).minus(customer.debt).gte(total);
      if (eligible) {
        const downPayment = chance(0.4) ? D(Math.floor(total.dividedBy(2).toNumber() / 5000) * 5000) : ZERO;
        kasbon = total.minus(downPayment);
        if (downPayment.greaterThan(0)) paymentPlan.push({ channel: cashChannel, amount: downPayment, receivable: false });
        paymentPlan.push({ channel: cashChannel, amount: kasbon, receivable: true });
      } else {
        const channel = weighted(channels);
        let amount = total;
        if (channel.type === "cash" && chance(0.7)) {
          const note = pick([5000, 10000, 50000, 100000]);
          amount = total.dividedBy(note).ceil().times(note);
        }
        paymentPlan.push({ channel, amount, receivable: false });
      }
    }
    const amountPaid = sum(paymentPlan.filter((p) => !p.receivable).map((p) => p.amount));
    const changeDue = opts.open ? ZERO : amountPaid.plus(kasbon).minus(total);

    const tx = withId("transaction", {
      business_id: businessId, outlet_id: outlet.id, cashier_id: cashier.id, customer_id: customer?.row.id ?? null,
      booking_id: null, cash_drawer_session_id: drawer.id, dining_table_id: opts.table?.id ?? null, guest_count: opts.guests ?? null,
      transaction_number: receiptNumber(outlet.id, daysAgo, "transaction"),
      order_type: cart.orderType, transaction_type: "sale", status: opts.open ? "open" : "completed",
      subtotal, discount_total: discountTotal, tax_total: taxTotal, service_charge_total: serviceTotal,
      rounding_adjustment: total.minus(raw), total, amount_paid: amountPaid, change_due: changeDue, total_cost: totalCost,
      delivery_address: cart.orderType === "delivery" ? (customer?.row.address ?? "Diantar ke alamat pelanggan") : null,
      delivery_fee: deliveryFee, notes: opts.notes ?? null,
      created_at: when, completed_at: opts.open ? null : when,
    });

    const sale: Sale = { tx, lines: [], payments: [], movements: [], customer, earned: 0 };
    const staff = technicians(outletKey);
    for (const l of lines) {
      const servedBy = feature.commission && l.item.commission && staff.length ? pick(staff) : null;
      const row = withId("transactionItem", {
        transaction_id: tx.id, item_id: need(items, l.key).id, variant_id: variantId(l.key, l.variant),
        served_by: servedBy?.id ?? null, item_name_snapshot: l.item.name,
        variant_name_snapshot: l.variant ? need(variants, `${l.key}:${l.variant}`).name : null,
        quantity: l.quantity, unit_price: l.unitPrice, unit_cost_snapshot: l.unitCost, subtotal: l.subtotal, notes: l.notes,
      });
      const line = { row, spec: l.item as ItemSpec, commissions: [] as Row[] };
      sale.lines.push(line);
      for (const m of l.modifiers) {
        withId("transactionItemModifier", {
          transaction_item_id: row.id, modifier_id: m.row.id, modifier_name_snapshot: m.row.name,
          price_adjustment_snapshot: m.row.price_adjustment,
        });
      }
      for (const d of l.deductions) {
        movement(d.stock, d.type, d.qty.negated(), cashier.id, when, { reference_type: "transaction", reference_id: tx.id });
        sale.movements.push({ stock: d.stock, qty: d.qty });
      }
      if (!opts.open && servedBy && l.item.commission) {
        const [type, value] = l.item.commission;
        const amount = money(type === "percentage" ? l.subtotal.times(D(value)).dividedBy(100) : l.quantity.times(D(value)));
        const entry = withId("commissionEntry", {
          business_id: businessId, user_id: servedBy.id, transaction_item_id: row.id, amount, is_paid: false, paid_at: null, created_at: when,
        });
        line.commissions.push(entry);
        commissionEntries.push(entry);
      }
    }
    for (const x of taxRows) withId("transactionTax", { transaction_id: tx.id, ...x.row });
    for (const row of discountRows) withId("transactionDiscount", { transaction_id: tx.id, ...row });
    if (voucher) {
      withId("voucherRedemption", {
        voucher_id: voucher.v.row.id, transaction_id: tx.id, customer_id: customer!.row.id, amount_applied: voucher.amount, redeemed_at: when,
      });
      voucher.v.row.usage_count += 1;
      voucher.v.usedBy.set(customer!.row.id, (voucher.v.usedBy.get(customer!.row.id) ?? 0) + 1);
    }
    for (const p of paymentPlan) {
      sale.payments.push(withId("payment", {
        transaction_id: tx.id, payment_channel_id: p.channel.row.id, channel_name_snapshot: p.channel.name, amount: p.amount,
        fee_amount: p.receivable ? ZERO : money(p.amount.times(p.channel.row.fee_percentage).dividedBy(100).plus(p.channel.row.fee_fixed)),
        reference_number: p.channel.type === "cash" ? null : `REF${int(100000000, 999999999)}`,
        is_receivable: p.receivable, paid_at: when,
      }));
    }
    if (customer && !opts.open) {
      if (kasbon.greaterThan(0)) recordKasbon(customer, tx.id, kasbon, daysAgo, cashier, when);
      customer.spent = customer.spent.plus(total);
      customer.visits += 1;
      if (redeemed > 0) {
        customer.points -= redeemed;
        withId("loyaltyPointEntry", {
          customer_id: customer.row.id, entry_type: "redeem", points: -redeemed, transaction_id: tx.id,
          notes: `Tukar poin senilai Rp${redeemValue.toFixed(0)}`, created_at: when,
        });
      }
      sale.earned = feature.loyalty ? total.dividedBy(D(spec.loyalty.pointsPerAmount)).floor().toNumber() : 0;
      if (sale.earned > 0) {
        customer.points += sale.earned;
        withId("loyaltyPointEntry", {
          customer_id: customer.row.id, entry_type: "earn", points: sale.earned, transaction_id: tx.id,
          notes: `Transaksi ${tx.transaction_number}`, created_at: when,
        });
      }
    }
    sales.push(sale);
    return sale;
  }

  /** Void penjualan tunai tanpa promo di shift yang sama (aturan yang sama dengan aplikasi). */
  function voidSale(sale: Sale, outletKey: string, reason: string) {
    const when = notFuture(plus(sale.tx.created_at, 6));
    const actor = managerOf(outletKey);
    for (const m of sale.movements) {
      movement(m.stock, "return_in", m.qty, actor.id, when, {
        reference_type: "transaction", reference_id: sale.tx.id, notes: `Void ${sale.tx.transaction_number}`,
      });
    }
    for (const line of sale.lines) {
      for (const entry of [...line.commissions]) {
        const reversal = withId("commissionEntry", {
          business_id: businessId, user_id: entry.user_id, transaction_item_id: line.row.id, amount: entry.amount.negated(),
          is_paid: false, paid_at: null, created_at: when,
        });
        commissionEntries.push(reversal);
      }
    }
    if (sale.customer) {
      sale.customer.spent = sale.customer.spent.minus(sale.tx.total);
      sale.customer.visits -= 1;
      if (sale.earned > 0) {
        sale.customer.points -= sale.earned;
        withId("loyaltyPointEntry", {
          customer_id: sale.customer.row.id, entry_type: "adjustment", points: -sale.earned, transaction_id: sale.tx.id,
          notes: `Void earn ${sale.tx.transaction_number}`, created_at: when,
        });
      }
    }
    audit(actor.id, "void_transaction", "transaction", sale.tx.id, when, { status: "void", reason },
      { status: "completed", total: sale.tx.total.toString(), transaction_number: sale.tx.transaction_number });
    Object.assign(sale.tx, { status: "void", void_reason: reason, voided_by: actor.id });
  }

  /** Retur 1 baris barang (tanpa promo/ongkir) dengan uang tunai dari laci hari ini; pajak & pembulatan prorata (computeRefund). */
  function refundSale(outletKey: string, daysAgo: number, when: Date, drawer: Row, reason: string): boolean {
    const outletId = need(outlets, outletKey).id;
    const candidates = sales.filter((s) =>
      s.tx.outlet_id === outletId && s.tx.status === "completed" && s.tx.transaction_type === "sale" &&
      s.tx.discount_total.isZero() && s.tx.delivery_fee.isZero() &&
      s.tx.created_at < at(daysAgo, 0) && s.tx.created_at > at(daysAgo + 5, 0) &&
      !s.payments.some((p) => p.is_receivable) &&
      s.lines.some((l) => (l.spec.type ?? "product") === "product" && !l.spec.recipe));
    if (!candidates.length) return false;
    const original = pick(candidates);
    const line = original.lines.find((l) => (l.spec.type ?? "product") === "product" && !l.spec.recipe)!;
    const actor = managerOf(outletKey);
    const value: Prisma.Decimal = line.row.subtotal;
    const cost = money(line.row.unit_cost_snapshot.times(line.row.quantity));
    const final = original.lines.length === 1;
    const ratio = value.dividedBy(original.tx.subtotal);
    const amount: Prisma.Decimal = final ? original.tx.total : money(original.tx.total.times(ratio));
    const tax = money(original.tx.tax_total.times(ratio));
    const service = money(original.tx.service_charge_total.times(ratio));
    const rounding = amount.minus(value.plus(tax).plus(service));
    const refund = withId("transaction", {
      business_id: businessId, outlet_id: outletId, cashier_id: actor.id, customer_id: original.tx.customer_id,
      booking_id: null, cash_drawer_session_id: drawer.id,
      transaction_number: receiptNumber(outletId, daysAgo, "refund"), order_type: original.tx.order_type,
      transaction_type: "refund", status: "completed", subtotal: value.negated(), discount_total: ZERO, tax_total: tax.negated(),
      service_charge_total: service.negated(), rounding_adjustment: rounding.negated(), total: amount.negated(), amount_paid: amount.negated(),
      change_due: ZERO, total_cost: cost.negated(), delivery_address: null, delivery_fee: ZERO,
      reference_transaction_id: original.tx.id, notes: reason, created_at: when, completed_at: when,
    });
    withId("transactionItem", {
      transaction_id: refund.id, item_id: line.row.item_id, variant_id: line.row.variant_id, served_by: null,
      item_name_snapshot: line.row.item_name_snapshot, variant_name_snapshot: line.row.variant_name_snapshot,
      quantity: line.row.quantity.negated(), unit_price: line.row.unit_price, unit_cost_snapshot: line.row.unit_cost_snapshot,
      subtotal: value.negated(), notes: null, refunded_item_id: line.row.id,
    });
    withId("payment", {
      transaction_id: refund.id, payment_channel_id: cashChannel.row.id, channel_name_snapshot: cashChannel.name,
      amount: amount.negated(), fee_amount: ZERO, reference_number: null, is_receivable: false, paid_at: when,
    });
    const stock = [...stocks.values()].find((s) =>
      s.row.outlet_id === outletId && s.row.item_id === line.row.item_id && s.row.variant_id === line.row.variant_id)!;
    movement(stock, "return_in", line.row.quantity, actor.id, when, {
      reference_type: "transaction", reference_id: refund.id, notes: `Refund ${refund.transaction_number}`,
    });
    line.row.is_refunded = true;
    original.tx.status = final ? "refunded" : "partially_refunded";
    const customer = original.customer;
    if (customer) {
      customer.spent = customer.spent.minus(amount);
      const entitled = D(original.earned).times(original.tx.total.minus(amount)).dividedBy(original.tx.total).floor().toNumber();
      const deduct = original.earned - entitled;
      if (deduct > 0) {
        customer.points -= deduct;
        withId("loyaltyPointEntry", {
          customer_id: customer.row.id, entry_type: "adjustment", points: -deduct, transaction_id: refund.id,
          notes: `Refund ${refund.transaction_number}`, created_at: when,
        });
      }
    }
    audit(actor.id, "refund_transaction", "transaction", original.tx.id, when, {
      status: original.tx.status, refund_id: refund.id, refund_number: refund.transaction_number, amount: amount.toString(),
      receivable_reduction: "0", channel: cashChannel.name,
      lines: [{ transaction_item_id: line.row.id, quantity: line.row.quantity.toString() }], reason,
    }, { status: "completed" });
    return true;
  }

  // ── Pembelian, transfer, penyesuaian, opname (dijalankan pada harinya) ──
  const suppliers = new Map<string, Row>(spec.suppliers.map((s) => [s.key, withId("supplier", {
    business_id: businessId, name: s.name, contact_person: s.contact, phone: s.phone, email: s.email, address: s.address,
  })]));

  function runPurchases(daysAgo: number) {
    for (const po of spec.purchases.filter((p) => p.daysAgo === daysAgo)) createPurchase(po, 485, 600);
  }

  /** Kulakan rutin: barang dengan supplier langganan yang sudah di bawah reorder level. */
  function autoRestock(daysAgo: number) {
    // Beberapa hari terakhir dibiarkan, supaya ada stok menipis & PO baru.
    if (daysAgo < 2 || daysAgo % (spec.restockEveryDays ?? 3) !== 0) return;
    for (const o of spec.outlets) {
      const bySupplier = new Map<string, [string, string | null, Amount, Amount, Amount][]>();
      for (const [key, stock] of stocks) {
        const [outletKey, itemKey, variant] = key.split("|");
        const item = need(itemSpecs, itemKey);
        // Barang yang memang tidak pernah distok di outlet ini tidak dikulak.
        if (!item.stock?.[variant ? `${o.key}:${variant}` : o.key]) continue;
        if (outletKey !== o.key || !item.supplier || stock.qty.greaterThan(D(stock.row.reorder_level).times(1.5))) continue;
        const qty = D(item.restockQty ?? (D(stock.row.reorder_level).times(4).ceil().toNumber() || 10)).toString();
        const cost = D(item.cost).plus(item.variants?.find((v) => v.key === variant)?.cost ?? 0).toString();
        const lines = bySupplier.get(item.supplier) ?? [];
        lines.push([itemKey, variant || null, qty, qty, cost]);
        bySupplier.set(item.supplier, lines);
      }
      for (const [supplier, lines] of bySupplier) {
        createPurchase({
          outlet: o.key, supplier, daysAgo, status: "received", lines, dueInDays: pick([0, 7, 14]),
          paidPercent: daysAgo > 12 ? 100 : pick([0, 50, 100, 100]),
        }, 455, 470, "Kulakan rutin");
      }
    }
  }

  function createPurchase(po: BusinessSpec["purchases"][number], createdMinute: number, receivedMinute: number, notes?: string) {
    {
      const daysAgo = po.daysAgo;
      const actor = managerOf(po.outlet);
      const created = notFuture(at(daysAgo, createdMinute));
      const receivedAt = notFuture(at(daysAgo, receivedMinute));
      const total = money(sum(po.lines.map(([, , ordered, , cost]) => D(ordered).times(D(cost)))));
      const paid = po.status === "draft" || po.status === "cancelled" ? ZERO : money(total.times(po.paidPercent).dividedBy(100));
      const order = withId("purchaseOrder", {
        business_id: businessId, outlet_id: need(outlets, po.outlet).id, supplier_id: need(suppliers, po.supplier).id,
        po_number: docNumber("PO", daysAgo), status: po.status, total_amount: total, amount_paid: paid,
        due_date: dayDate(daysAgo - po.dueInDays), notes: notes ?? null,
        created_by: actor.id, created_at: created, ordered_at: po.status === "draft" ? null : notFuture(plus(created, 5)),
        received_at: po.status === "received" ? receivedAt : null,
      });
      // Pembayaran ke supplier (utang dagang), sama dengan ProcurementService.payPurchaseOrder.
      if (paid.greaterThan(0)) {
        const paidAt = notFuture(po.paidPercent >= 100 && po.dueInDays > 0 ? at(Math.max(daysAgo - int(1, po.dueInDays), 0), 700) : receivedAt);
        const payment = withId("purchaseOrderPayment", {
          business_id: businessId, purchase_order_id: order.id, amount: paid, method: pick(["transfer", "transfer", "cash"]),
          paid_from_drawer: false, notes: po.paidPercent >= 100 ? "Lunas" : "Bayar sebagian (DP)", paid_at: paidAt, created_by: actor.id, created_at: paidAt,
        });
        audit(actor.id, "pay_purchase_order", "purchase_order", order.id, paidAt, {
          payment_id: payment.id, amount: paid.toString(), method: payment.method, paid_from_drawer: false,
          paid_at: paidAt.toISOString(), amount_paid: paid.toString(),
        }, { amount_paid: "0" });
      }
      const received: { id: string; quantity: string }[] = [];
      for (const [item, variant, ordered, got, cost] of po.lines) {
        const row = withId("purchaseOrderItem", {
          purchase_order_id: order.id, item_id: need(items, item).id, variant_id: variantId(item, variant),
          quantity_ordered: D(ordered), quantity_received: D(got), unit_cost: D(cost),
        });
        if (D(got).greaterThan(0)) {
          receive(need(stocks, stockKey(po.outlet, item, variant)), D(got), D(cost), "purchase_in", actor.id, receivedAt, {
            reference_type: "purchase_order", reference_id: order.id, notes: order.po_number,
          });
          received.push({ id: row.id, quantity: String(got) });
        }
      }
      audit(actor.id, "create_purchase_order", "purchase_order", order.id, created, { po_number: order.po_number, total_amount: total.toString(), status: "draft" });
      if (po.status !== "draft") {
        const next = po.status === "cancelled" ? "cancelled" : "ordered";
        audit(actor.id, next === "cancelled" ? "cancel_purchase_order" : "order_purchase_order", "purchase_order", order.id, notFuture(plus(created, 20)), { status: next }, { status: "draft" });
      }
      if (received.length) {
        audit(actor.id, "receive_purchase_order", "purchase_order", order.id, receivedAt, { status: po.status, items: received }, { status: "ordered" });
      }
    }
  }

  function runStockEvents(daysAgo: number) {
    for (const tr of spec.transfers.filter((x) => x.daysAgo === daysAgo)) {
      const actor = managerOf(tr.from);
      const created = notFuture(at(daysAgo, 490));
      const transfer = withId("stockTransfer", {
        business_id: businessId, from_outlet_id: need(outlets, tr.from).id, to_outlet_id: need(outlets, tr.to).id,
        transfer_number: docNumber("TRF", daysAgo), status: tr.status, notes: tr.notes, created_by: actor.id,
        created_at: created, received_at: tr.status === "received" ? notFuture(at(daysAgo, 640)) : null,
      });
      audit(actor.id, "create_stock_transfer", "stock_transfer", transfer.id, created, { transfer_number: transfer.transfer_number, status: "draft" });
      for (const [item, variant, wanted] of tr.lines) {
        const source = need(stocks, stockKey(tr.from, item, variant));
        // Penjualan acak bisa menghabiskan stok sumber — kirim seadanya (aplikasi juga menolak stok minus).
        const moving = tr.status === "sent" || tr.status === "received";
        const quantity = moving ? Prisma.Decimal.min(D(wanted), source.qty).toString() : wanted;
        if (moving && D(quantity).lte(0)) continue;
        withId("stockTransferItem", { stock_transfer_id: transfer.id, item_id: need(items, item).id, variant_id: variantId(item, variant), quantity: D(quantity) });
        if (!moving) continue;
        const cost = source.avg;
        const ref = { reference_type: "stock_transfer", reference_id: transfer.id };
        movement(source, "transfer_out", D(quantity).negated(), actor.id, notFuture(at(daysAgo, 510)), { unit_cost: cost, notes: transfer.transfer_number, ...ref });
        if (tr.status === "received") {
          receive(need(stocks, stockKey(tr.to, item, variant)), D(quantity), cost, "transfer_in", managerOf(tr.to).id, transfer.received_at, { notes: transfer.transfer_number, ...ref });
        }
      }
      if (tr.status === "sent" || tr.status === "received") audit(actor.id, "send_stock_transfer", "stock_transfer", transfer.id, notFuture(at(daysAgo, 510)), { status: "sent" }, { status: "draft" });
      if (tr.status === "received") audit(managerOf(tr.to).id, "receive_stock_transfer", "stock_transfer", transfer.id, transfer.received_at, { status: "received" }, { status: "sent" });
      if (tr.status === "cancelled") audit(actor.id, "cancel_stock_transfer", "stock_transfer", transfer.id, notFuture(at(daysAgo, 540)), { status: "cancelled" }, { status: "draft" });
    }
    for (const a of spec.adjustments.filter((x) => x.daysAgo === daysAgo)) {
      const actor = managerOf(a.outlet);
      const stock = need(stocks, stockKey(a.outlet, a.item, a.variant));
      const when = notFuture(at(daysAgo, 1180));
      const before = stock.qty;
      const quantity = Prisma.Decimal.max(D(a.quantity), stock.qty.negated());
      if (quantity.isZero()) continue;
      movement(stock, a.type, quantity, actor.id, when, { reference_type: "manual", notes: a.reason });
      audit(actor.id, "adjust_stock", "inventory", stock.row.id, when,
        { quantity_on_hand: stock.qty.toString(), reason: a.reason }, { quantity_on_hand: before.toString() });
    }
    for (const o of spec.opnames.filter((x) => x.daysAgo === daysAgo)) {
      const actor = managerOf(o.outlet);
      const when = notFuture(at(daysAgo, 1230));
      const opname = withId("stockOpname", {
        outlet_id: need(outlets, o.outlet).id, opname_number: docNumber("OPN", daysAgo), status: o.status, notes: o.notes,
        created_by: actor.id, created_at: when, completed_at: o.status === "completed" ? notFuture(plus(when, 25)) : null,
      });
      audit(actor.id, "create_stock_opname", "stock_opname", opname.id, when, { opname_number: opname.opname_number, status: "draft" });
      const deltas: Row[] = [];
      for (const [key, stock] of stocks) {
        const [outletKey, item, variant] = key.split("|");
        if (outletKey !== o.outlet) continue;
        const difference = Prisma.Decimal.max(D(o.differences.find(([i, v]) => i === item && (v ?? "") === variant)?.[2] ?? 0), stock.qty.negated());
        // Kolom "difference" generated oleh database — jangan diisi.
        // Draf: sebagian baris sudah dihitung (progres "x dari y"), sisanya belum.
        const counted = o.status === "completed" || !difference.isZero() || chance(0.55);
        withId("stockOpnameItem", {
          stock_opname_id: opname.id, item_id: stock.row.item_id, variant_id: stock.row.variant_id,
          system_qty: stock.qty, counted_qty: stock.qty.plus(difference),
          counted_at: counted ? (o.status === "completed" ? opname.completed_at : notFuture(plus(when, int(2, 20)))) : null,
        });
        if (o.status === "completed" && !difference.isZero()) {
          movement(stock, "adjustment", difference, actor.id, opname.completed_at, {
            reference_type: "stock_opname", reference_id: opname.id, notes: `Stock opname ${opname.opname_number}`,
          });
          deltas.push({ item_id: stock.row.item_id, variant_id: stock.row.variant_id, difference: difference.toString() });
        }
      }
      if (o.status === "completed") {
        audit(actor.id, "complete_stock_opname", "stock_opname", opname.id, opname.completed_at, { status: "completed", differences: deltas }, { status: "draft" });
      }
    }
  }

  // ── Pesanan (pre-order) — sama dengan PreorderService + closeBill/void ──
  interface Preorder {
    tx: Row;
    lines: Row[];
    customer: CustomerState;
    deposits: Row[];
    taxRows: Row[];
    eventDay: number;
    cancelDay: number | null;
    extraDepositDay: number | null;
    /** Sudah diantar tapi pelunasan belum dicatat (tampil "terlambat"). */
    unpaid?: boolean;
  }
  interface DayContext {
    daysAgo: number;
    drawer: Row;
    cashier: Row;
    from: number;
    to: number;
    cashFlow: (flow: string, amount: Prisma.Decimal, reason: string, when: Date, paymentId: string | null, userId: string) => void;
  }
  const po = feature.preorders ? spec.preorders : undefined;
  if (feature.preorders && !po) throw new Error(`[${spec.name}] features.preorders butuh spec.preorders`);
  const preorders: Preorder[] = [];
  const channelType = (id: string) => channels.find((c) => c.row.id === id)!.type;
  const dayMinute = (ctx: DayContext) => notFuture(at(ctx.daysAgo, int(ctx.from, ctx.to)));

  function repriced(order: Preorder, when: Date, daysAgo: number) {
    const promo = autoDiscounts(order.lines, order.tx.subtotal, when, daysAgo);
    return { promo, ...finishTotals(promo.remaining, order.tx.delivery_fee) };
  }

  function addDeposit(order: Preorder, amount: Prisma.Decimal, channel: (typeof channels)[number], when: Date, ctx: DayContext) {
    const paidSoFar = sum(order.deposits.map((p) => p.amount));
    if (amount.greaterThan(order.tx.total.minus(paidSoFar))) throw new Error(`[${spec.name}] DP melebihi sisa tagihan`);
    const payment = withId("payment", {
      transaction_id: order.tx.id, payment_channel_id: channel.row.id, channel_name_snapshot: channel.name, amount,
      fee_amount: money(amount.times(channel.row.fee_percentage).dividedBy(100).plus(channel.row.fee_fixed)),
      reference_number: channel.type === "cash" ? null : `TRF${int(100000000, 999999999)}`,
      is_receivable: false, is_deposit: true, received_by: ctx.cashier.id, paid_at: when,
    });
    order.deposits.push(payment);
    order.tx.amount_paid = paidSoFar.plus(amount);
    if (channel.type === "cash") {
      ctx.cashFlow("cash_in", amount, `DP pesanan ${order.tx.transaction_number} — ${order.customer.row.name}`.slice(0, 150), when, payment.id, ctx.cashier.id);
    }
  }

  function createPreorder(ctx: DayContext) {
    const cart = weighted(po!.carts);
    const lines = buildLines(cart, po!.outlet, false);
    if (!lines) return;
    const when = dayMinute(ctx);
    const outlet = need(outlets, po!.outlet);
    const customer = pick(customers);
    const lead = int(...po!.leadDays);
    const eventDay = ctx.daysAgo - lead;
    const takeaway = chance(po!.takeawayChance ?? 0.25);
    const deliveryFee = takeaway ? ZERO : D(pick(po!.deliveryFees));
    const subtotal = sum(lines.map((l) => l.subtotal));
    const tx = withId("transaction", {
      business_id: businessId, outlet_id: outlet.id, cashier_id: ctx.cashier.id, customer_id: customer.row.id,
      booking_id: null, cash_drawer_session_id: null, transaction_number: receiptNumber(outlet.id, ctx.daysAgo, "transaction"),
      order_type: takeaway ? "takeaway" : "delivery", transaction_type: "sale", status: "open",
      scheduled_at: at(eventDay, pick(po!.minutes)), preorder_stage: "pending",
      subtotal, total_cost: money(sum(lines.map((l) => l.unitCost.times(l.quantity)))), amount_paid: ZERO, change_due: ZERO,
      delivery_address: takeaway ? null : customer.row.address, delivery_fee: deliveryFee,
      notes: chance(0.75) ? pick(po!.notes) : null, created_at: when, completed_at: null,
    });
    for (const l of lines) {
      l.row = withId("transactionItem", {
        transaction_id: tx.id, item_id: need(items, l.key).id, variant_id: variantId(l.key, l.variant), served_by: null,
        item_name_snapshot: l.item.name, variant_name_snapshot: l.variant ? need(variants, `${l.key}:${l.variant}`).name : null,
        quantity: l.quantity, unit_price: l.unitPrice, unit_cost_snapshot: l.unitCost, subtotal: l.subtotal, notes: l.notes,
      });
      for (const m of l.modifiers) {
        withId("transactionItemModifier", {
          transaction_item_id: l.row.id, modifier_id: m.row.id, modifier_name_snapshot: m.row.name, price_adjustment_snapshot: m.row.price_adjustment,
        });
      }
    }
    const order: Preorder = { tx, lines, customer, deposits: [], taxRows: [], eventDay, cancelDay: null, extraDepositDay: null };
    // Total sementara (diskon otomatis & pajak dihitung ulang saat pelunasan).
    const priced = repriced(order, when, ctx.daysAgo);
    order.taxRows = priced.taxRows.map((x) => x.row);
    Object.assign(tx, {
      discount_total: subtotal.minus(priced.promo.remaining), tax_total: priced.taxTotal, service_charge_total: priced.serviceTotal,
      rounding_adjustment: priced.total.minus(priced.raw), total: priced.total,
    });
    preorders.push(order);

    if (chance(po!.depositChance ?? 0.85)) {
      const percent = pick(po!.depositPercents);
      const amount = percent >= 100
        ? priced.total
        : Prisma.Decimal.min(priced.total, D(Math.max(1, Math.round((priced.total.toNumber() * percent) / 100 / 10000)) * 10000));
      addDeposit(order, amount, weighted(channels), when, ctx);
    }
    if (lead >= 3 && chance(po!.cancelChance)) order.cancelDay = ctx.daysAgo - int(1, lead - 1);
    else if (lead >= 3 && order.tx.amount_paid.lessThan(order.tx.total) && chance(0.35)) order.extraDepositDay = ctx.daysAgo - int(1, lead - 1);
  }

  function cancelPreorder(order: Preorder, ctx: DayContext) {
    const when = dayMinute(ctx);
    const actor = managerOf(po!.outlet);
    const reason = pick(po!.cancelReasons);
    let returned = ZERO;
    let fromDrawer = ZERO;
    for (const p of order.deposits) {
      returned = returned.plus(p.amount);
      if (channelType(p.payment_channel_id) !== "cash") continue;
      fromDrawer = fromDrawer.plus(p.amount);
      // DP tunai besar sudah disetor ke bank — uangnya diambil dulu dari brankas.
      if (p.amount.gte(100000)) ctx.cashFlow("cash_in", p.amount, `Ambil dari brankas untuk kembalikan DP ${order.tx.transaction_number}`, plus(when, -2), null, actor.id);
      ctx.cashFlow("cash_out", p.amount, `Kembalikan DP pesanan ${order.tx.transaction_number}`, when, p.id, actor.id);
    }
    audit(actor.id, "cancel_open_bill", "transaction", order.tx.id, when, {
      status: "void", reason,
      ...(returned.greaterThan(0) ? { deposits_returned: returned.toString(), deposits_returned_from_drawer: fromDrawer.toString() } : {}),
    }, { status: "open", total: order.tx.total.toString(), transaction_number: order.tx.transaction_number });
    Object.assign(order.tx, { status: "void", void_reason: reason, voided_by: actor.id });
  }

  function completePreorder(order: Preorder, when: Date, ctx: DayContext) {
    const { tx, customer } = order;
    for (const l of order.lines) {
      for (const d of l.deductions) movement(d.stock, d.type, d.qty.negated(), ctx.cashier.id, when, { reference_type: "transaction", reference_id: tx.id });
    }
    const priced = repriced(order, when, ctx.daysAgo);
    const total = priced.total;
    const deposits = sum(order.deposits.map((p) => p.amount));
    if (deposits.greaterThan(total)) throw new Error(`[${spec.name}] DP ${tx.transaction_number} melebihi total saat pelunasan`);
    for (const row of priced.promo.rows) withId("transactionDiscount", { transaction_id: tx.id, ...row });
    order.taxRows = priced.taxRows.map((x) => x.row);

    const due = total.minus(deposits);
    let paid = ZERO;
    let kasbon = ZERO;
    if (due.greaterThan(0)) {
      const payment = (channel: (typeof channels)[number], amount: Prisma.Decimal, receivable: boolean) => withId("payment", {
        transaction_id: tx.id, payment_channel_id: channel.row.id, channel_name_snapshot: channel.name, amount,
        fee_amount: receivable ? ZERO : money(amount.times(channel.row.fee_percentage).dividedBy(100).plus(channel.row.fee_fixed)),
        reference_number: channel.type === "cash" || receivable ? null : `REF${int(100000000, 999999999)}`,
        is_receivable: receivable, paid_at: when,
      });
      if (feature.kasbon && D(customer.row.credit_limit).minus(customer.debt).gte(due) && chance(po!.kasbonChance ?? 0.1)) {
        kasbon = due;
        payment(cashChannel, due, true);
        recordKasbon(customer, tx.id, due, ctx.daysAgo, ctx.cashier, when);
      } else {
        const channel = weighted(channels);
        paid = channel.type === "cash" && chance(0.6) ? due.dividedBy(50000).ceil().times(50000) : due;
        payment(channel, paid, false);
      }
    }
    const amountPaid = deposits.plus(paid);
    Object.assign(tx, {
      status: "completed", completed_at: when, cash_drawer_session_id: ctx.drawer.id, preorder_stage: "ready",
      discount_total: tx.subtotal.minus(priced.promo.remaining), tax_total: priced.taxTotal, service_charge_total: priced.serviceTotal,
      rounding_adjustment: total.minus(priced.raw), total, amount_paid: amountPaid, change_due: amountPaid.plus(kasbon).minus(total),
    });
    customer.spent = customer.spent.plus(total);
    customer.visits += 1;
    const earned = feature.loyalty ? total.dividedBy(D(spec.loyalty.pointsPerAmount)).floor().toNumber() : 0;
    if (earned > 0) {
      customer.points += earned;
      withId("loyaltyPointEntry", {
        customer_id: customer.row.id, entry_type: "earn", points: earned, transaction_id: tx.id,
        notes: `Transaksi ${tx.transaction_number}`, created_at: when,
      });
    }
  }

  /** Pagi hari: belanja bahan yang kurang untuk pesanan hari ini (fitur "Kebutuhan bahan" → PO). */
  function shopForPreorders(daysAgo: number) {
    const demand = new Map<Stock, Prisma.Decimal>();
    for (const order of preorders.filter((o) => o.tx.status === "open" && o.eventDay === daysAgo)) {
      for (const l of order.lines) for (const d of l.deductions) demand.set(d.stock, (demand.get(d.stock) ?? ZERO).plus(d.qty));
    }
    const bySupplier = new Map<string, [string, string | null, Amount, Amount, Amount][]>();
    for (const [stock, qty] of demand) {
      const target = qty.plus(D(stock.row.reorder_level));
      if (stock.qty.gte(target)) continue;
      const key = [...stocks].find(([, s]) => s === stock)![0];
      const [, itemKey, variant] = key.split("|");
      const item = need(itemSpecs, itemKey);
      if (!item.supplier) throw new Error(`[${spec.name}] bahan pesanan tanpa supplier: ${itemKey}`);
      // Sekalian stok untuk beberapa hari ke depan (jumlah kulak biasa).
      const buy = target.minus(stock.qty).plus(D(item.restockQty ?? stock.row.reorder_level)).ceil().toString();
      const lines = bySupplier.get(item.supplier) ?? [];
      lines.push([itemKey, variant || null, buy, buy, D(item.cost).plus(item.variants?.find((v) => v.key === variant)?.cost ?? 0).toString()]);
      bySupplier.set(item.supplier, lines);
    }
    for (const [supplier, lines] of bySupplier) {
      createPurchase({ outlet: po!.outlet, supplier, daysAgo, status: "received", lines, dueInDays: 0, paidPercent: 100 }, 320, 350,
        `Belanja bahan pesanan ${ymd(daysAgo)}`);
    }
  }

  function runPreorders(ctx: DayContext) {
    const { daysAgo } = ctx;
    for (const order of preorders.filter((o) => o.tx.status === "open")) {
      if (order.extraDepositDay === daysAgo) {
        const rest = order.tx.total.minus(order.tx.amount_paid);
        const amount = chance(0.5) ? rest : Prisma.Decimal.min(rest, D(Math.max(1, Math.round(rest.toNumber() / 2 / 10000)) * 10000));
        addDeposit(order, amount, pick(channels.filter((c) => c.type !== "cash").concat(cashChannel)), dayMinute(ctx), ctx);
      }
      if (order.cancelDay === daysAgo) cancelPreorder(order, ctx);
      if (order.eventDay === daysAgo && order.tx.status === "open") {
        // Diserahkan ±20–60 menit sebelum jadwal antar (masih dalam jam laci buka).
        const when = plus(order.tx.scheduled_at, -int(20, 60));
        const unpaid = daysAgo === 1 && !preorders.some((o) => o.unpaid) && order.tx.order_type === "delivery";
        if (when > now) continue;
        if (unpaid) {
          order.unpaid = true;
          continue;
        }
        completePreorder(order, when < at(daysAgo, ctx.from) ? at(daysAgo, ctx.from) : when, ctx);
      }
    }
    const count = daysAgo === 0 ? Math.min(int(...po!.perDay), 2) : int(...po!.perDay);
    for (let i = 0; i < count; i++) createPreorder(ctx);
  }

  // ── Booking ──
  const booking = (data: {
    outletKey: string; customer: CustomerState; scheduled: Date; status: string; created: Date;
    items: { item_id: string; variant_id: string | null; quantity: Prisma.Decimal }[]; assignee?: string; transactionId?: string; notes: string;
  }) => {
    const staff = technicians(data.outletKey);
    const duration = spec.items.find((i) => items.get(i.key)!.id === data.items[0].item_id)?.durationMinutes ?? 60;
    const created = notFuture(data.created);
    const stamp = new Date(created.getTime() + TZ_OFFSET_HOURS * 3600_000).toISOString().slice(0, 10).replace(/-/g, "");
    const row = withId("booking", {
      business_id: businessId, outlet_id: need(outlets, data.outletKey).id, customer_id: data.customer.row.id,
      assigned_to: data.assignee ?? (staff.length ? pick(staff).id : null), booking_number: `BKG-${stamp}-${randomUUID().slice(0, 8).toUpperCase()}`,
      scheduled_at: data.scheduled, duration_minutes: duration, status: data.status,
      transaction_id: data.transactionId ?? null, notes: data.notes, created_at: created,
    });
    for (const item of data.items) withId("bookingItem", { booking_id: row.id, ...item });
    audit(managerOf(data.outletKey).id, "create_booking", "booking", row.id, created, { booking_number: row.booking_number, status: "pending" });
    return row;
  };

  // ── Simulasi harian ──
  for (let daysAgo = HISTORY_DAYS; daysAgo >= 0; daysAgo--) {
    // Perubahan harga: transaksi sebelum hari ini memakai harga lama.
    for (const change of spec.priceChanges.filter((c) => c.daysAgo === daysAgo)) {
      const item = need(items, change.item);
      price.set(change.item, item.base_price);
      audit(owner().id, "update_item_price", "item", item.id, at(daysAgo, 450),
        { base_price: item.base_price.toString() }, { base_price: String(change.oldPrice) });
    }
    autoRestock(daysAgo);
    runPurchases(daysAgo);
    if (po) shopForPreorders(daysAgo);
    for (const o of spec.outlets) {
      const cashiers = staffOf(o.key, "cashier");
      const cashier = cashiers[daysAgo % cashiers.length];
      // Hari ini hanya sampai jam sekarang; bila belum jam buka, pakai 90 menit terakhir.
      const nowMinute = Math.floor((now.getTime() - at(0, 0).getTime()) / 60_000);
      let from = OPEN_MINUTE;
      let to = CLOSE_MINUTE;
      if (daysAgo === 0) {
        to = Math.min(CLOSE_MINUTE, nowMinute - 1);
        if (to - from < 60) from = Math.max(0, to - 90);
        to = Math.max(from, to);
      }
      const openedAt = notFuture(at(daysAgo, Math.max(0, from - 20)));
      const drawer = withId("cashDrawerSession", {
        outlet_id: need(outlets, o.key).id, opened_by: cashier.id, closed_by: null, opening_balance: D(o.openingCash),
        closing_balance: null, expected_balance: null, status: "open", opened_at: openedAt, closed_at: null, notes: null,
      });
      const movements: Row[] = [];
      const drawerMovement = (flow: string, amount: number, reason: string, minute: number) => movements.push(withId("cashDrawerMovement", {
        cash_drawer_session_id: drawer.id, flow_type: flow, amount: D(amount), reason, created_by: cashier.id,
        created_at: notFuture(at(daysAgo, minute)),
      }));
      // Pesanan dulu: bahan yang dibeli pagi ini untuk pesanan tidak terpakai penjualan biasa.
      if (po?.outlet === o.key) {
        runPreorders({
          daysAgo, drawer, cashier, from, to,
          cashFlow: (flow, amount, reason, when, paymentId, userId) => movements.push(withId("cashDrawerMovement", {
            cash_drawer_session_id: drawer.id, flow_type: flow, amount, reason, created_by: userId, created_at: when, payment_id: paymentId,
          })),
        });
      }
      const full = int(...o.salesPerDay);
      const count = daysAgo === 0 ? Math.max(3, Math.round((full * (to - from)) / (CLOSE_MINUTE - OPEN_MINUTE))) : full;
      const minutes = Array.from({ length: count }, () => int(from, to)).sort((a, b) => a - b);
      const drawerSales: Sale[] = [];
      for (const minute of minutes) {
        const customer = chance(spec.memberChance ?? 0.65) ? pick(customers) : null;
        const cart = weighted(spec.carts.filter((c) => !c.openBill && (!c.outlets || c.outlets.includes(o.key))));
        const seating = seat(cart, o.key);
        const sale = seating && checkout(o.key, daysAgo, notFuture(at(daysAgo, minute)), cart, drawer, cashier, {
          ...seating, customer, kasbon: feature.kasbon && chance(customer && invoicedCustomers.has(customer.row.name) ? 0.45 : spec.kasbonChance ?? 0.12), voucher: chance(0.12), redeem: chance(0.15),
        });
        if (!sale) {
          failedCarts.set(o.key, (failedCarts.get(o.key) ?? 0) + 1);
          continue;
        }
        drawerSales.push(sale);
        // Sebagian layanan pelanggan datang dari booking.
        const services = sale.lines.filter((l) => l.spec.type === "service");
        if (feature.bookings && customer && services.length && sale.tx.status === "completed" && chance(0.12)) {
          const scheduled = plus(sale.tx.created_at, -int(60, 180));
          const row = booking({
            outletKey: o.key, customer, scheduled, status: "completed", created: plus(scheduled, -int(600, 2000)),
            items: services.map((l) => ({ item_id: l.row.item_id, variant_id: l.row.variant_id, quantity: l.row.quantity })),
            assignee: services[0].row.served_by ?? undefined, transactionId: sale.tx.id, notes: pick(spec.bookingNotes),
          });
          sale.tx.booking_id = row.id;
        }
        // Salah input → void (hanya tunai, tanpa promo/voucher/poin/kasbon).
        if (!sale.tx.booking_id && sale.tx.discount_total.isZero() && sale.payments.every((p) => !p.is_receivable) &&
            sale.payments[0]?.channel_name_snapshot === cashChannel.name && chance(daysAgo === 0 ? 0.08 : 0.025)) {
          voidSale(sale, o.key, pick(["Salah input item", "Pelanggan batal", "Salah jumlah"]));
        }
      }

      if (daysAgo % 3 === 0 || daysAgo === 0) {
        const e = pick(spec.drawerExpenses);
        drawerMovement("cash_out", e.amount, e.reason, int(from, to));
      }
      if (daysAgo % 9 === 4) drawerMovement("cash_in", 100000, "Tambah uang receh", from);
      const every = spec.refundEveryDays ?? 7;
      if (daysAgo % every === 3 % every) {
        refundSale(o.key, daysAgo, notFuture(at(daysAgo, int(from + 30, to))), drawer, pick(spec.refundReasons ?? ["Barang tidak sesuai / dikembalikan"]));
      }

      if (daysAgo > 0) {
        const cashIds = new Set([cashChannel.row.id]);
        const counted = (t.transaction ?? []).filter((x) => x.cash_drawer_session_id === drawer.id && x.status !== "void" && x.status !== "open");
        const countedIds = new Set(counted.map((x) => x.id));
        const tendered = sum((t.payment ?? []).filter((p) => countedIds.has(p.transaction_id) && !p.is_receivable && !p.is_deposit && cashIds.has(p.payment_channel_id)).map((p) => p.amount));
        const flows = sum(movements.map((m) => (m.flow_type === "cash_in" ? m.amount : m.amount.negated())));
        let expected = D(o.openingCash).plus(flows).plus(tendered).minus(sum(counted.map((x) => x.change_due)));
        // Setor ke bank bila laci terlalu penuh.
        if (expected.greaterThan(1_500_000)) {
          const deposit = expected.dividedBy(500000).floor().minus(1).times(500000);
          drawerMovement("cash_out", deposit.toNumber(), "Setor ke rekening usaha", to);
          expected = expected.minus(deposit);
        }
        const gap = chance(0.12) ? pick([-5000, -2000, 1000, 2000]) : 0;
        Object.assign(drawer, {
          status: "closed", closed_by: cashier.id, closed_at: at(daysAgo, CLOSE_MINUTE + 20), expected_balance: expected,
          closing_balance: expected.plus(gap), notes: gap ? (gap < 0 ? "Selisih kurang, kemungkinan salah kembalian" : "Selisih lebih") : null,
        });
        for (const u of spec.users.filter((u) => u.role !== "owner" && u.outlets[0] === o.key)) {
          if (chance(0.1)) continue; // libur
          add("shift", { id: randomUUID(), outlet_id: need(outlets, o.key).id, user_id: need(users, u.key).id, clock_in: at(daysAgo, OPEN_MINUTE - int(5, 30)), clock_out: at(daysAgo, CLOSE_MINUTE + int(0, 40)) });
        }
      } else {
        for (const u of spec.users.filter((u) => u.role !== "owner" && u.outlets[0] === o.key)) {
          add("shift", { id: randomUUID(), outlet_id: need(outlets, o.key).id, user_id: need(users, u.key).id, clock_in: openedAt, clock_out: null });
        }
        // Order yang masih terbuka (belum dibayar/diambil).
        let openCount = 0;
        const here = spec.carts.filter((c) => !c.outlets || c.outlets.includes(o.key));
        const openCarts = spec.carts.some((c) => c.openBill) ? here.filter((c) => c.openBill) : here.filter((c) => c.orderType === "service");
        // Keranjang bercatatan sendiri dibuka berurutan, sekali masing-masing — catatannya cocok dengan isinya.
        const ordered = openCarts.length > 0 && openCarts.every((c) => c.openNote);
        const limit = ordered ? openCarts.length : spec.openBillNotes.length;
        for (let attempt = 0; attempt < 30 && openCarts.length && openCount < limit && (!ordered || attempt < openCarts.length); attempt++) {
          const cart = ordered ? openCarts[attempt] : weighted(openCarts);
          const seating = seat(cart, o.key, true);
          if (!seating) break;
          const sale = checkout(o.key, 0, notFuture(at(0, int(from, to))), cart, drawer, cashier, {
            ...seating, open: true, customer: pick(customers), notes: cart.openNote ?? spec.openBillNotes[openCount],
          });
          if (sale) openCount++;
          else if (seating.table) occupied.delete(seating.table.id);
        }
      }
    }
    runStockEvents(daysAgo);

    // Komisi dibayar tiap pekan; pekan berjalan masih terutang.
    if (daysAgo > 0 && daysAgo % 7 === 0) {
      const when = at(daysAgo, 1270);
      const unpaid = commissionEntries.filter((e) => !e.is_paid && e.created_at <= when);
      for (const staffId of new Set(unpaid.map((e) => e.user_id))) {
        const entries = unpaid.filter((e) => e.user_id === staffId);
        const net = sum(entries.map((e) => e.amount));
        if (net.lte(0)) continue;
        // Sama dengan CommissionService.markPaid: pembayaran dicatat sebagai pengeluaran "Komisi staf".
        const staffSpec = spec.users.find((u) => need(users, u.key).id === staffId)!;
        const jobs = entries.filter((e) => e.amount.greaterThan(0)).length;
        const expense = withId("expense", {
          business_id: businessId, outlet_id: need(outlets, staffSpec.outlets[0]).id, category_id: expenseCategory("Komisi staf").id,
          amount: net, description: `Komisi ${staffSpec.name} (${jobs} pekerjaan)`, expense_date: dayDate(daysAgo),
          created_by: owner().id, created_at: when,
        });
        for (const e of entries) Object.assign(e, { is_paid: true, paid_at: when, payout_expense_id: expense.id });
        audit(owner().id, "pay_commission", "user", staffId, when, {
          entry_ids: entries.map((e) => e.id), amount: net.toString(), expense_id: expense.id, paid_from_drawer: false,
        });
      }
    }
  }

  // ── Booking mendatang & yang batal / tidak datang ──
  const serviceItems = spec.items.filter((i) => i.type === "service" && !i.variants && i.pricing !== "open" && i.durationMinutes);
  const upcoming: [number, number, string][] = [
    [0, 17 * 60, "in_progress"], [0, 18 * 60 + 30, "confirmed"], [-1, 9 * 60, "confirmed"], [-1, 13 * 60, "pending"],
    [-2, 10 * 60 + 30, "confirmed"], [-3, 15 * 60, "pending"], [-5, 11 * 60, "pending"], [4, 10 * 60, "cancelled"], [8, 14 * 60, "no_show"],
  ];
  for (const o of feature.bookings ? spec.outlets : []) {
    for (const [daysAgo, minute, status] of upcoming) {
      const service = pick(serviceItems.filter((i) => !i.unavailableAt?.includes(o.key)));
      const scheduled = status === "in_progress" ? plus(now, -30) : at(daysAgo, minute);
      booking({
        outletKey: o.key, customer: pick(customers), scheduled, status,
        created: at(Math.max(daysAgo, 0) + int(1, 3), int(600, 1100)),
        items: [{ item_id: need(items, service.key).id, variant_id: null, quantity: D(1) }], notes: pick(spec.bookingNotes),
      });
    }
  }

  // ── Faktur instansi: kasbon digabung per periode, dilunasi via transfer ──
  // Aturan sama dengan InvoiceService: hanya penjualan selesai, satu faktur aktif per
  // transaksi, satu pelanggan per faktur, nomor FKT/YYYY/MM/NNNN per bulan pada outlet tertua.
  if (spec.invoices?.length) {
    const receivableOf = new Map((t.customerReceivable ?? []).map((r) => [r.transaction_id as string, r]));
    const outletKeyOf = new Map([...outlets].map(([key, row]) => [row.id as string, key]));
    const anchorId = [...outlets.values()].map((o) => o.id as string).sort()[0]; // created_at sama → id terkecil
    interface Draft {
      cfg: InvoiceSpec; customer: CustomerState; sales: Sale[]; issueDay: number; when: Date; by: Row;
      cancel?: { when: Date; reason: string; billTo: string };
    }
    const drafts: Draft[] = [];
    for (const cfg of spec.invoices) {
      const customer = customers.find((c) => c.row.name === cfg.customer)!;
      const pending = sales
        .filter((s) => s.customer === customer && s.tx.transaction_type === "sale" && s.tx.status === "completed" && receivableOf.has(s.tx.id))
        .sort((a, b) => a.tx.created_at.getTime() - b.tx.created_at.getTime());
      let first = true;
      for (let d = START - cfg.everyDays; d >= 1; d -= cfg.everyDays) {
        const when = at(d, int(900, 1020));
        const batch: Sale[] = [];
        while (pending.length && pending[0].tx.created_at < when) batch.push(pending.shift()!);
        if (!batch.length) continue;
        const by = chance(0.5) ? owner() : managerOf(outletKeyOf.get(batch[0].tx.outlet_id)!);
        if (first && cfg.cancelFirst) {
          drafts.push({ cfg, customer, sales: batch, issueDay: d, when, by, cancel: { when: plus(when, 40), reason: cfg.cancelFirst, billTo: customer.row.name } });
          drafts.push({ cfg, customer, sales: batch, issueDay: d, when: plus(when, 55), by });
        } else {
          drafts.push({ cfg, customer, sales: batch, issueDay: d, when, by });
        }
        first = false;
      }
    }

    drafts.sort((a, b) => a.when.getTime() - b.when.getTime());
    const invoiceCounters = new Map<string, Row>();
    const invoiceLabels = new Map<string, string>();
    for (const draft of drafts) {
      const { cfg, customer, issueDay } = draft;
      const month = ymd(issueDay).slice(0, 7);
      let counter = invoiceCounters.get(month);
      if (!counter) {
        counter = add("documentCounter", {
          business_id: businessId, outlet_id: anchorId, doc_type: "invoice", period: new Date(`${month}-01T00:00:00.000Z`), last_number: 0,
        });
        invoiceCounters.set(month, counter);
      }
      counter.last_number += 1;
      const number = `FKT/${month.slice(0, 4)}/${month.slice(5, 7)}/${String(counter.last_number).padStart(4, "0")}`;
      const invoice = withId("invoice", {
        business_id: businessId, outlet_id: draft.sales[0].tx.outlet_id, customer_id: customer.row.id, invoice_number: number,
        bill_to_name: draft.cancel?.billTo ?? cfg.billTo ?? customer.row.name, bill_to_address: cfg.address ?? customer.row.address ?? null,
        issue_date: dayDate(issueDay), due_date: dayDate(issueDay - cfg.dueDays), notes: cfg.notes ?? null,
        created_by: draft.by.id, created_at: draft.when, updated_at: draft.cancel?.when ?? draft.when,
        cancelled_at: draft.cancel?.when ?? null, cancelled_by: draft.cancel ? owner().id : null, cancel_reason: draft.cancel?.reason ?? null,
      });
      draft.sales.forEach((sale, index) => {
        let label = invoiceLabels.get(sale.tx.id); // terbitan ulang memakai judul bagian yang sama
        if (!label) {
          const main = sale.lines.find((l) => l.spec.type === "service") ?? sale.lines[0];
          label = `${main.row.item_name_snapshot}${cfg.units?.length ? ` · ${pick(cfg.units)}` : ""}`.slice(0, 150);
          invoiceLabels.set(sale.tx.id, label);
        }
        withId("invoiceTransaction", { invoice_id: invoice.id, transaction_id: sale.tx.id, label, sort_order: index });
      });
      if (draft.cancel) {
        audit(owner().id, "cancel_invoice", "invoice", invoice.id, draft.cancel.when, { reason: draft.cancel.reason }, {
          invoice_number: number, bill_to_name: invoice.bill_to_name, transactions: draft.sales.map((s) => s.tx.transaction_number),
        });
        continue;
      }

      // Pembayaran faktur: satu transfer dibagi ke kasbon sesuai urutan bagian.
      const payDay = issueDay - int(2, Math.max(2, cfg.dueDays));
      if (payDay < 1 || !chance(cfg.payChance ?? 0.85)) continue;
      const receivables = draft.sales.map((s) => receivableOf.get(s.tx.id)!).filter((r) => r.status !== "paid");
      const due = sum(receivables.map((r) => D(r.amount).minus(r.amount_paid)));
      let remaining = chance(0.2) ? D(Math.max(50000, Math.floor(due.dividedBy(2).toNumber() / 50000) * 50000)) : due;
      if (remaining.greaterThan(due)) remaining = due;
      const paidAt = at(payDay, int(600, 900));
      const receivedBy = chance(0.5) ? owner() : managerOf(outletKeyOf.get(invoice.outlet_id)!);
      for (const receivable of receivables) {
        if (remaining.lessThanOrEqualTo(0)) break;
        const amount = Prisma.Decimal.min(D(receivable.amount).minus(receivable.amount_paid), remaining);
        withId("receivablePayment", {
          receivable_id: receivable.id, amount, payment_method: "bank_transfer", received_by: receivedBy.id, paid_at: paidAt,
          notes: `Faktur ${number}`,
        });
        receivable.amount_paid = D(receivable.amount_paid).plus(amount);
        receivable.status = receivable.amount_paid.gte(receivable.amount) ? "paid" : "partially_paid";
        customer.debt = customer.debt.minus(amount);
        remaining = remaining.minus(amount);
      }
    }
  }

  // ── Pesanan yang masih aktif: tahap dapur & baris pajak (hasil hitung terakhir) ──
  for (const order of preorders) {
    for (const row of order.taxRows) withId("transactionTax", { transaction_id: order.tx.id, ...row });
    if (order.tx.status !== "open") continue;
    const scheduled: Date = order.tx.scheduled_at;
    order.tx.preorder_stage =
      order.eventDay > 0 ? "ready"
        : order.eventDay === 0 ? (scheduled.getTime() - now.getTime() < 3 * 3600_000 ? "ready" : "in_progress")
          : order.eventDay === -1 && chance(0.5) ? "in_progress" : "pending";
  }

  for (const [, list] of tables) for (const tb of list) if (occupied.has(tb.row.id)) tb.row.status = "occupied";

  // ── Pengeluaran ──
  for (const e of spec.expenses) {
    withId("expense", {
      business_id: businessId, outlet_id: need(outlets, e.outlet).id, category_id: expenseCategory(e.category).id,
      amount: D(e.amount), description: e.description, expense_date: dayDate(e.daysAgo),
      created_by: managerOf(e.outlet).id, created_at: notFuture(at(e.daysAgo, 700)),
    });
  }

  // ── Nilai akhir stok & pelanggan ──
  for (const [key, stock] of stocks) {
    const [outletKey, itemKey] = key.split("|");
    stock.row.quantity_on_hand = stock.qty;
    stock.row.avg_cost = stock.avg;
    if (need(itemSpecs, itemKey).lowStockAt?.includes(outletKey)) stock.row.reorder_level = stock.qty.ceil().plus(3);
  }
  for (const c of customers) {
    Object.assign(c.row, { loyalty_points: c.points, total_spent: c.spent, visit_count: c.visits });
  }

  // Target omzet Dashboard: ±10% di atas rata-rata 30 hari terakhir.
  for (const [, outlet] of outlets) {
    const recent = (t.transaction ?? []).filter((x) =>
      x.outlet_id === outlet.id && x.transaction_type === "sale" && x.status !== "void" && x.status !== "open" &&
      x.created_at >= at(30, 0) && x.created_at < at(0, 0));
    const daily = sum(recent.map((x) => x.total)).dividedBy(30).times(1.1).dividedBy(50000).ceil().times(50000);
    add("outletSalesTarget", {
      outlet_id: outlet.id, business_id: businessId, daily_amount: daily,
      monthly_amount: daily.times(30).dividedBy(1_000_000).ceil().times(1_000_000), updated_at: now,
    });
  }

  // ── Tulis atomik, urutan mengikuti foreign key ──
  const order = [
    "outlet", "outletSalesTarget", "device", "diningTable", "user", "userOutlet", "userPermission", "paymentChannel", "tax", "loyaltyProgram",
    "category", "unit", "item", "itemVariant", "recipe", "bundleComponent", "priceTier", "outletItem", "outletItemPrice",
    "modifierGroup", "modifier", "itemModifierGroup", "inventory", "customer", "expenseCategory", "expense", "discount", "voucher", "supplier",
    "purchaseOrder", "purchaseOrderItem", "purchaseOrderPayment", "stockTransfer", "stockTransferItem", "stockOpname", "stockOpnameItem",
    "stockMovement", "cashDrawerSession", "shift", "booking", "bookingItem", "transaction", "transactionItem",
    "transactionItemModifier", "transactionTax", "transactionDiscount", "voucherRedemption", "payment", "cashDrawerMovement",
    "loyaltyPointEntry", "customerReceivable", "receivablePayment", "commissionEntry", "invoice", "invoiceTransaction", "documentCounter", "auditLog",
  ];
  const unknown = Object.keys(t).filter((k) => !order.includes(k));
  if (unknown.length) throw new Error(`Tabel belum masuk urutan insert: ${unknown.join(", ")}`);

  // Booking ↔ transaksi saling menunjuk: booking ditulis tanpa transaction_id, ditautkan sesudahnya.
  const bookingLinks = (t.booking ?? []).filter((b) => b.transaction_id).map((b) => ({ id: b.id, transaction_id: b.transaction_id }));
  for (const b of t.booking ?? []) b.transaction_id = null;
  // Refund menunjuk penjualan asli — insert berurutan waktu supaya induk selalu lebih dulu.
  t.transaction.sort((a, b) => Number(!!a.reference_transaction_id) - Number(!!b.reference_transaction_id));
  t.transactionItem.sort((a, b) => Number(!!a.refunded_item_id) - Number(!!b.refunded_item_id));

  await prisma.$transaction(
    async (db) => {
      await db.business.create({
        data: {
          id: businessId, name: spec.name, business_type: spec.businessType, email: spec.email, phone: spec.phone,
          address: spec.address, created_at: at(START + 5, 530),
        },
      });
      for (const table of order) {
        const rows = t[table] ?? [];
        for (let i = 0; i < rows.length; i += 500) {
          await (db as any)[table].createMany({ data: rows.slice(i, i + 500) });
        }
      }
      for (const link of bookingLinks) {
        await db.booking.update({ where: { id: link.id }, data: { transaction_id: link.transaction_id } });
      }
      await db.businessSetting.create({
        data: {
          business_id: businessId, receipt_header: spec.receiptHeader, receipt_footer: spec.receiptFooter,
          rounding: "nearest_100", low_stock_alert: true, enable_bookings: feature.bookings, enable_kasbon: feature.kasbon,
          enable_loyalty: feature.loyalty, enable_commission: feature.commission, receipt_via_whatsapp: true,
          kasbon_due_days: spec.kasbonDueDays ?? 14, theme_color: spec.theme ?? "blue", enable_preorders: feature.preorders, enable_tables: feature.tables,
        },
      });
    },
    { maxWait: 20_000, timeout: 180_000 },
  );

  const count = (table: string) => (t[table] ?? []).length;
  console.log(`\nSelesai: ${spec.name} (business_id ${businessId})`);
  console.log(
    `  ${count("outlet")} outlet, ${count("user")} user, ${count("item")} item, ${count("customer")} pelanggan, ` +
      `${count("transaction")} transaksi (${preorders.length} pesanan), ${count("booking")} booking, ${count("purchaseOrder")} PO, ${count("expense")} pengeluaran`,
  );
  if (failedCarts.size) console.log(`  keranjang batal (stok kurang/item tidak dijual di outlet): ${[...failedCarts].map(([k, n]) => `${k}=${n}`).join(", ")}`);
  for (const u of spec.users) {
    console.log(`  ${u.role.padEnd(8)} ${u.email}  /  ${u.password}${u.pin ? `  (PIN ${u.pin})` : ""}`);
  }
}
