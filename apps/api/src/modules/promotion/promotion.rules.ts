import { BadRequestException } from "@nestjs/common";
import { Prisma, type discount_scope, type discount_type } from "@bisnismu/db";
import { nextDate, resolveTimeZone, zonedDayStart } from "../../common/utils/business-time";

// Aturan bersama diskon otomatis & voucher.

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_MINUTE = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function businessTimeZone(db: Prisma.TransactionClient, business_id: string): Promise<string> {
  const business = await db.business.findUnique({ where: { id: business_id }, select: { timezone: true } });
  return resolveTimeZone(business?.timezone);
}

/**
 * Tanggal tanpa jam (YYYY-MM-DD) dibaca sebagai tanggal kalender usaha, dan
 * tanggal selesai berlaku sampai akhir hari itu. Nilai ber-jam dipakai apa adanya.
 * null = kosongkan batas; undefined = tidak diubah.
 */
export function parsePromoDate(
  value: string | null | undefined,
  timeZone: string,
  edge: "start" | "end",
): Date | null | undefined {
  if (value === undefined || value === null) return value;
  if (!DATE_ONLY.test(value)) return new Date(value);
  return edge === "start" ? zonedDayStart(value, timeZone) : new Date(zonedDayStart(nextDate(value), timeZone).getTime() - 1);
}

export function assertPromoWindow(start: Date | null | undefined, end: Date | null | undefined) {
  if (start && end && end <= start) {
    throw new BadRequestException("Tanggal selesai tidak boleh sebelum tanggal mulai");
  }
}

export function assertPromoValue(type: discount_type, value: Prisma.Decimal | number) {
  const amount = new Prisma.Decimal(String(value));
  if (amount.lessThanOrEqualTo(0)) throw new BadRequestException("Nilai diskon harus lebih dari 0");
  if (type === "percentage" && amount.greaterThan(100)) {
    throw new BadRequestException("Diskon persen maksimal 100%");
  }
}

function idList(value: unknown, label: string): string[] {
  const ids = Array.isArray(value) ? [...new Set(value)] : [];
  if (ids.length === 0 || !ids.every((id): id is string => typeof id === "string" && UUID.test(id))) {
    throw new BadRequestException(`Pilih minimal satu ${label}`);
  }
  return ids as string[];
}

/**
 * conditions disimpan sebagai JSONB bebas bentuk, tapi mesin penjualan mengabaikan
 * isi yang salah bentuk — promo jadi berlaku terlalu luas atau tidak pernah jalan.
 * Hanya kunci yang relevan dengan scope yang disimpan.
 */
export async function normalizeDiscountConditions(
  db: Prisma.TransactionClient,
  business_id: string,
  scope: discount_scope,
  raw: Record<string, unknown>,
): Promise<Prisma.InputJsonObject> {
  const result: Record<string, Prisma.InputJsonValue> = {};

  const days = raw.days_of_week;
  if (days !== undefined && days !== null) {
    if (!Array.isArray(days) || !days.every((d) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6)) {
      throw new BadRequestException("Hari promo tidak valid");
    }
    if (days.length > 0) result.days_of_week = ([...new Set(days)] as number[]).sort((a, b) => a - b);
  }

  for (const key of ["hour_start", "hour_end"] as const) {
    const hour = raw[key];
    if (hour === undefined || hour === null || hour === "") continue;
    if (typeof hour !== "string" || !HOUR_MINUTE.test(hour)) {
      throw new BadRequestException("Jam promo harus berformat HH:MM");
    }
    result[key] = hour;
  }
  if (result.hour_start && result.hour_end && result.hour_end <= result.hour_start) {
    throw new BadRequestException("Jam selesai harus setelah jam mulai (promo lewat tengah malam belum didukung)");
  }

  if (scope === "category") {
    const ids = idList(raw.category_ids, "kategori");
    const found = await db.category.count({ where: { id: { in: ids }, business_id, deleted_at: null } });
    if (found !== ids.length) throw new BadRequestException("Ada kategori yang tidak ditemukan");
    result.category_ids = ids;
  } else if (scope === "specific_items") {
    const ids = idList(raw.item_ids, "produk");
    const found = await db.item.count({ where: { id: { in: ids }, business_id, deleted_at: null } });
    if (found !== ids.length) throw new BadRequestException("Ada produk yang tidak ditemukan");
    result.item_ids = ids;
  } else if (scope === "min_purchase") {
    const min = raw.min_amount;
    if (typeof min !== "number" || !Number.isFinite(min) || min <= 0) {
      throw new BadRequestException("Isi minimal belanja");
    }
    result.min_amount = min;
  }

  return result;
}
