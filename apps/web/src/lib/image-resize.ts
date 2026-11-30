/** Sisi terpanjang foto produk setelah dikecilkan — cukup tajam untuk kartu kasir 2× DPI. */
const MAX_SIDE = 800;
const QUALITY = 0.85;

export const ACCEPTED_IMAGE_TYPES = "image/jpeg,image/png,image/webp";

/**
 * Kecilkan foto dari kamera HP (bisa 4–12 MB) jadi WebP ±50–150 KB sebelum
 * diunggah. Foto yang sudah kecil tetap dikodekan ulang supaya metadata EXIF
 * (lokasi GPS dsb.) ikut terbuang.
 */
export async function resizeImage(file: File, maxSide = MAX_SIDE): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Pilih berkas gambar (JPG, PNG, atau WebP).");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Foto tidak bisa dibaca. Coba foto lain.");
  });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Browser tidak mendukung pengolahan foto.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const toBlob = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, QUALITY));
  // Safari lama tidak bisa menghasilkan WebP → toBlob jatuh ke PNG; pakai JPEG saja.
  const webp = await toBlob("image/webp");
  const blob = webp?.type === "image/webp" ? webp : await toBlob("image/jpeg");
  if (!blob) throw new Error("Gagal memproses foto.");
  return blob;
}
