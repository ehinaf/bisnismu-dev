import { BadRequestException } from "@nestjs/common";
import { assertPromoValue, assertPromoWindow, normalizeDiscountConditions, parsePromoDate } from "./promotion.rules";

const ID_A = "11111111-1111-4111-8111-111111111111";
const ID_B = "22222222-2222-4222-8222-222222222222";

describe("parsePromoDate", () => {
  it("tanggal tanpa jam mengikuti zona waktu usaha, tanggal selesai sampai akhir hari", () => {
    expect(parsePromoDate("2026-12-01", "Asia/Jakarta", "start")).toEqual(new Date("2026-11-30T17:00:00.000Z"));
    expect(parsePromoDate("2026-12-31", "Asia/Jakarta", "end")).toEqual(new Date("2026-12-31T16:59:59.999Z"));
    expect(parsePromoDate("2026-12-31", "Asia/Jayapura", "end")).toEqual(new Date("2026-12-31T14:59:59.999Z"));
  });

  it("nilai ber-jam dipakai apa adanya; null dan undefined diteruskan", () => {
    expect(parsePromoDate("2026-12-01T10:00:00.000Z", "Asia/Jakarta", "end")).toEqual(new Date("2026-12-01T10:00:00.000Z"));
    expect(parsePromoDate(null, "Asia/Jakarta", "start")).toBeNull();
    expect(parsePromoDate(undefined, "Asia/Jakarta", "start")).toBeUndefined();
  });

  it("promo satu hari (mulai = selesai) sah, selesai sebelum mulai ditolak", () => {
    const start = parsePromoDate("2026-12-01", "Asia/Jakarta", "start");
    expect(() => assertPromoWindow(start, parsePromoDate("2026-12-01", "Asia/Jakarta", "end"))).not.toThrow();
    expect(() => assertPromoWindow(start, parsePromoDate("2026-11-30", "Asia/Jakarta", "end"))).toThrow(BadRequestException);
  });
});

describe("assertPromoValue", () => {
  it("menolak nol dan persen di atas 100", () => {
    expect(() => assertPromoValue("percentage", 100)).not.toThrow();
    expect(() => assertPromoValue("fixed_amount", 150000)).not.toThrow();
    expect(() => assertPromoValue("percentage", 100.01)).toThrow("maksimal 100%");
    expect(() => assertPromoValue("fixed_amount", 0)).toThrow("lebih dari 0");
  });
});

describe("normalizeDiscountConditions", () => {
  const db = () => ({ category: { count: jest.fn() }, item: { count: jest.fn() } });
  const run = (mock: ReturnType<typeof db>, scope: Parameters<typeof normalizeDiscountConditions>[2], raw: Record<string, unknown>) =>
    normalizeDiscountConditions(mock as never, "biz-1", scope, raw);

  it("membuang kunci yang tidak relevan dengan scope", async () => {
    await expect(
      run(db(), "all_items", { days_of_week: [6, 5, 5], hour_start: "14:00", hour_end: "17:00", item_ids: [ID_A], x: 1 }),
    ).resolves.toEqual({ days_of_week: [5, 6], hour_start: "14:00", hour_end: "17:00" });
  });

  it("menolak hari, jam, dan rentang jam yang salah", async () => {
    await expect(run(db(), "all_items", { days_of_week: [7] })).rejects.toThrow(BadRequestException);
    await expect(run(db(), "all_items", { hour_start: "9:00" })).rejects.toThrow(BadRequestException);
    await expect(run(db(), "all_items", { hour_start: "22:00", hour_end: "02:00" })).rejects.toThrow(BadRequestException);
  });

  it("scope kategori/produk wajib berisi id milik usaha ini", async () => {
    const mock = db();
    await expect(run(mock, "category", {})).rejects.toThrow("kategori");
    await expect(run(mock, "specific_items", { item_ids: ["bukan-uuid"] })).rejects.toThrow("produk");

    mock.item.count.mockResolvedValue(1);
    await expect(run(mock, "specific_items", { item_ids: [ID_A, ID_B] })).rejects.toThrow("tidak ditemukan");
    expect(mock.item.count).toHaveBeenCalledWith({
      where: { id: { in: [ID_A, ID_B] }, business_id: "biz-1", deleted_at: null },
    });

    mock.category.count.mockResolvedValue(1);
    await expect(run(mock, "category", { category_ids: [ID_A] })).resolves.toEqual({ category_ids: [ID_A] });
  });

  it("scope minimal belanja wajib punya nominal", async () => {
    await expect(run(db(), "min_purchase", {})).rejects.toThrow("minimal belanja");
    await expect(run(db(), "min_purchase", { min_amount: 50000 })).resolves.toEqual({ min_amount: 50000 });
  });
});
