import { Prisma } from "@bisnismu/db";
import { toHttpException } from "./prisma-exception.filter";

const error = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError("gagal", { code, clientVersion: "test", meta });
const duplicate = (fields: string[]) => error("P2002", { driverAdapterError: { cause: { constraint: { fields } } } });

describe("PrismaExceptionFilter.toHttpException", () => {
  it.each([
    [duplicate(["business_id", "sku"]), 409, "SKU sudah dipakai produk lain (termasuk yang sudah dinonaktifkan)"],
    [duplicate(["business_id", '"symbol"']), 409, "Simbol satuan sudah dipakai"],
    [error("P2002", { target: ["outlet_id", "name"] }), 409, "Nama sudah dipakai"],
    [duplicate(["inventory_id", "client_ref"]), 409, "Data yang sama sudah ada"],
    [error("P2003"), 400, "Data terkait tidak ditemukan atau masih dipakai"],
    [error("P2025"), 404, "Data tidak ditemukan"],
    [error("P2000"), 400, "Isian terlalu panjang"],
    [error("P2020"), 400, "Angka di luar batas yang bisa disimpan"],
  ])("memetakan %# ke status yang tepat", (input, status, message) => {
    const mapped = toHttpException(input)!;
    expect(mapped.getStatus()).toBe(status);
    expect(mapped.message).toBe(message);
  });

  it("kode lain dibiarkan menjadi 500", () => {
    expect(toHttpException(error("P2010"))).toBeNull();
  });
});
