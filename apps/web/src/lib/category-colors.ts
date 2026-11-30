// Warna kategori untuk tile kasir (ala Square). Disimpan sebagai "hue saturasi"
// supaya satu warna bisa dipakai sebagai latar redup, garis, dan teks yang
// kontrasnya tetap terjaga di mode terang & gelap (lihat ProductCard).
const PALETTE = [
  "212 70%", // biru
  "152 45%", // hijau
  "28 80%", // jingga
  "268 45%", // ungu
  "350 60%", // merah muda
  "186 55%", // teal
  "45 85%", // kuning
  "220 12%", // abu kebiruan
];

function hueSaturation(categoryId: string | null): string | null {
  if (!categoryId) return null;
  let hash = 0;
  for (let i = 0; i < categoryId.length; i++) hash = (hash * 31 + categoryId.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

/** Warna tetap per kategori (hash id) — sama di setiap perangkat & sesi. */
export function categoryColor(categoryId: string | null): string | null {
  const hs = hueSaturation(categoryId);
  return hs ? `hsl(${hs} 55%)` : null;
}

/** "hue saturasi" untuk variabel CSS --cat (dipakai kelas arbitrer Tailwind). */
export function categoryHue(categoryId: string | null): string | null {
  return hueSaturation(categoryId);
}

/** Dua huruf pengenal produk: "Es Teh Manis" → "ET", "Kopi" → "KO". */
export function productInitials(name: string): string {
  // Tanda baca di awal kata dibuang: "Suryadi (Kepala Mekanik)" → "SK", bukan "S(".
  const words = name
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+/u, ""))
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
