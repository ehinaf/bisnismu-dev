import { ArgumentsHost, BadRequestException, Catch, ConflictException, HttpException, Logger, NotFoundException } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";
import { Prisma } from "@bisnismu/db";

// Kolom unik yang bisa diisi pengguna → pesan yang menyebut isiannya.
const DUPLICATE_MESSAGES: Record<string, string> = {
  sku: "SKU sudah dipakai produk lain (termasuk yang sudah dinonaktifkan)",
  symbol: "Simbol satuan sudah dipakai",
  email: "Email sudah terdaftar",
  code: "Kode sudah dipakai",
  name: "Nama sudah dipakai",
};

/** Kolom pada batasan unik yang dilanggar (bentuk driver adapter, atau meta.target lama). */
function uniqueFields(meta: Record<string, unknown> | undefined): string[] {
  const adapter = meta?.driverAdapterError as { cause?: { constraint?: { fields?: unknown } } } | undefined;
  const fields = adapter?.cause?.constraint?.fields ?? meta?.target;
  return Array.isArray(fields) ? fields.map((field) => String(field).replace(/"/g, "")) : [];
}

export function toHttpException(error: Prisma.PrismaClientKnownRequestError): HttpException | null {
  switch (error.code) {
    case "P2002": {
      // Indeks ekspresi melaporkan kolomnya sebagai "lower(email::text)" — cocokkan per kata.
      const fields = uniqueFields(error.meta);
      const field = Object.keys(DUPLICATE_MESSAGES).find((name) => fields.some((value) => new RegExp(`\\b${name}\\b`).test(value)));
      return new ConflictException(field ? DUPLICATE_MESSAGES[field] : "Data yang sama sudah ada");
    }
    case "P2003":
      return new BadRequestException("Data terkait tidak ditemukan atau masih dipakai");
    case "P2025":
      return new NotFoundException("Data tidak ditemukan");
    case "P2000":
      return new BadRequestException("Isian terlalu panjang");
    case "P2020":
      return new BadRequestException("Angka di luar batas yang bisa disimpan");
    default:
      return null;
  }
}

/**
 * Dipasang global: kesalahan Prisma yang disebabkan isian pengguna dibalas 4xx.
 * Kode lain tetap 500. Service yang menangani sendiri (mis. idempotency P2002)
 * tidak terpengaruh karena errornya tidak sampai ke sini.
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  catch(error: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const mapped = toHttpException(error);
    // Tetap tercatat: P2003/P2025 juga bisa berarti bug di server.
    if (mapped) this.logger.warn(`${error.code} ${error.message.trim().split("\n").pop()}`);
    super.catch(mapped ?? error, host);
  }
}
