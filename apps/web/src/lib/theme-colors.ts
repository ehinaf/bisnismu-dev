import type { ThemeColor } from "@/lib/types";

/** Kunci cache perangkat — juga dibaca skrip awal di app/layout.tsx (sebelum React). */
export const ACCENT_STORAGE_KEY = "bisnismu-accent";

/**
 * Pilihan warna tema. Nilai warna lengkap (terang & gelap) ada di globals.css;
 * `swatch` hanya untuk contoh di Pengaturan (= --primary mode terang).
 * Merah, kuning, dan oranye sengaja tidak ada: itu warna status (galat &
 * peringatan) yang harus tetap berbeda dari warna tombol biasa.
 */
export const THEME_COLOR_OPTIONS: ReadonlyArray<{ value: ThemeColor; label: string; swatch: string }> = [
  { value: "blue", label: "Biru", swatch: "hsl(224 76% 48%)" },
  { value: "teal", label: "Toska", swatch: "hsl(188 86% 27%)" },
  { value: "green", label: "Hijau", swatch: "hsl(152 76% 26%)" },
  { value: "purple", label: "Ungu", swatch: "hsl(262 68% 48%)" },
  { value: "pink", label: "Merah muda", swatch: "hsl(333 74% 42%)" },
  { value: "graphite", label: "Grafit", swatch: "hsl(215 28% 24%)" },
];

const isThemeColor = (value: unknown): value is ThemeColor =>
  THEME_COLOR_OPTIONS.some((o) => o.value === value);

/**
 * Terapkan warna tema ke seluruh halaman. `remember` menyimpannya di perangkat
 * supaya halaman masuk & muat ulang langsung berwarna sama (pratinjau di
 * Pengaturan tidak diingat). Nilai tak dikenal jatuh ke biru bawaan.
 */
export function applyThemeColor(color: string | null | undefined, { remember = true } = {}) {
  const value: ThemeColor = isThemeColor(color) ? color : "blue";
  const root = document.documentElement;
  if (value === "blue") delete root.dataset.accent;
  else root.dataset.accent = value;
  if (!remember) return;
  try {
    if (value === "blue") localStorage.removeItem(ACCENT_STORAGE_KEY);
    else localStorage.setItem(ACCENT_STORAGE_KEY, value);
  } catch {
    // Penyimpanan diblokir: warna tetap diterapkan setelah pengaturan dimuat.
  }
}
