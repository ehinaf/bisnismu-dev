import type { RoundingMode, UserRole } from "@/lib/types";

/** Sama dengan komentar kolom businesses.business_type di skema. */
export const BUSINESS_TYPES: Array<{ value: string; label: string }> = [
  { value: "retail", label: "Toko / retail" },
  { value: "fnb", label: "Makanan & minuman" },
  { value: "jasa", label: "Jasa (laundry, salon, bengkel)" },
  { value: "grosir", label: "Grosir" },
  { value: "campuran", label: "Campuran" },
];

/** Zona waktu Indonesia; nilai lain (diisi lewat API) tetap ditampilkan apa adanya. */
export const TIME_ZONES: Array<{ value: string; label: string; hint: string }> = [
  { value: "Asia/Jakarta", label: "WIB", hint: "Jawa, Sumatra, Kalbar, Kalteng" },
  { value: "Asia/Makassar", label: "WITA", hint: "Bali, Nusa Tenggara, Sulawesi, Kaltim, Kalsel" },
  { value: "Asia/Jayapura", label: "WIT", hint: "Maluku, Papua" },
];

export const ROUNDING_OPTIONS: Array<{ value: RoundingMode; label: string }> = [
  { value: "none", label: "Tanpa pembulatan" },
  { value: "nearest_100", label: "Ke Rp100 terdekat" },
  { value: "nearest_500", label: "Ke Rp500 terdekat" },
  { value: "nearest_1000", label: "Ke Rp1.000 terdekat" },
  { value: "up_100", label: "Naik ke kelipatan Rp100" },
  { value: "up_500", label: "Naik ke kelipatan Rp500" },
];

/** Sama dengan applyRounding() di API (sales.pricing.ts) — hanya untuk contoh di layar. */
export function roundTotal(total: number, mode: RoundingMode): number {
  const step = mode.endsWith("_100") ? 100 : mode.endsWith("_500") ? 500 : mode === "nearest_1000" ? 1000 : 0;
  if (!step) return total;
  return mode.startsWith("up_") ? Math.ceil(total / step) * step : Math.round(total / step) * step;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: "Pemilik",
  admin: "Admin",
  manager: "Manajer",
  cashier: "Kasir",
  staff: "Staf",
};

/** Ringkasan akses tiap peran — sama dengan penjaga menu & API. */
export const ROLE_HINTS: Record<UserRole, string> = {
  owner: "Pemilik usaha, semua akses",
  admin: "Semua menu, termasuk Pengaturan",
  manager: "Produk, stok, laporan, void & refund",
  cashier: "Kasir, laci kas, dan booking",
  staff: "Pengerja layanan, akses kasir",
};

/** Urutan tampil di daftar pengguna. */
export const ROLE_ORDER: UserRole[] = ["owner", "admin", "manager", "cashier", "staff"];

/** Peran ini selalu memegang semua izin (sama dengan PRIVILEGED_ROLES di API). */
export const PRIVILEGED_ROLES: UserRole[] = ["owner", "admin", "manager"];

/** Sama dengan manageableRoles() di API (tenant/staff-roles.ts). */
export function manageableRoles(role: UserRole): UserRole[] {
  if (role === "owner") return ["admin", "manager", "cashier", "staff"];
  if (role === "admin") return ["manager", "cashier", "staff"];
  return [];
}

/** Angka desimal ketikan pengguna ("0,7") → number; null bila tidak valid. */
export function parseDecimal(text: string, decimals: number): number | null {
  const value = text.trim().replace(",", ".") || "0";
  const pattern = new RegExp(`^\\d{1,3}(\\.\\d{1,${decimals}})?$`);
  if (!pattern.test(value) || Number(value) > 100) return null;
  return Number(value);
}
