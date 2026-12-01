import { Transform } from "class-transformer";

/** Email disimpan & dicari dalam huruf kecil tanpa spasi — keyboard HP sering membesarkan huruf pertama. */
export const normalizeEmail = (value: string) => value.trim().toLowerCase();

/** Dekorator DTO: rapikan email sebelum divalidasi (ValidationPipe memakai transform: true). */
export const NormalizeEmail = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === "string" ? normalizeEmail(value) : value));

/**
 * Filter Prisma untuk mencari email tanpa membedakan huruf besar-kecil — akun lama
 * bisa saja tersimpan dengan huruf besar sebelum email dinormalkan.
 */
export const emailEquals = (email: string) => ({ equals: normalizeEmail(email), mode: "insensitive" as const });
