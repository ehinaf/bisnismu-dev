import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join, normalize, sep } from "node:path";
import { PrismaService } from "../../prisma/prisma.service";
import { UPLOAD_URL_PREFIX, uploadDir } from "../../common/utils/uploads";
import { ItemService } from "./item.service";

/** Batas ukuran foto produk. Web sudah mengecilkan foto ke ±800px sebelum unggah. */
export const MAX_ITEM_IMAGE_BYTES = 2 * 1024 * 1024;

export interface UploadedImage {
  buffer: Buffer;
  size: number;
}

/**
 * Jenis gambar dikenali dari isi berkas (magic bytes), bukan nama/mimetype
 * kiriman klien — supaya berkas lain tidak bisa disajikan sebagai "foto".
 */
export function detectImageExtension(buffer: Buffer): "jpg" | "png" | "webp" | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

@Injectable()
export class ItemImageService {
  private readonly logger = new Logger(ItemImageService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly items: ItemService,
  ) {}

  async upload(business_id: string, id: string, file: UploadedImage | undefined) {
    if (!file?.buffer?.length) throw new BadRequestException("Pilih foto produk.");
    if (file.size > MAX_ITEM_IMAGE_BYTES) throw new BadRequestException("Ukuran foto maksimal 2 MB.");
    const ext = detectImageExtension(file.buffer);
    if (!ext) throw new BadRequestException("Foto harus berformat JPG, PNG, atau WebP.");

    const existing = await this.items.getOne(business_id, id);
    const relative = join("items", business_id, `${randomUUID()}.${ext}`);
    const target = join(uploadDir(), relative);
    await mkdir(join(uploadDir(), "items", business_id), { recursive: true });
    await writeFile(target, file.buffer);

    try {
      const item = await this.prisma.item.update({
        where: { id: existing.id },
        data: { image_url: `${UPLOAD_URL_PREFIX}${relative.split(sep).join("/")}` },
      });
      await this.removeFile(existing.image_url, business_id);
      return item;
    } catch (err) {
      await unlink(target).catch(() => undefined);
      throw err;
    }
  }

  async remove(business_id: string, id: string) {
    const existing = await this.items.getOne(business_id, id);
    const item = await this.prisma.item.update({ where: { id: existing.id }, data: { image_url: null } });
    await this.removeFile(existing.image_url, business_id);
    return item;
  }

  /** Hapus berkas foto lama milik bisnis ini; URL eksternal / milik bisnis lain dibiarkan. */
  private async removeFile(url: string | null, business_id: string) {
    const prefix = `${UPLOAD_URL_PREFIX}items/${business_id}/`;
    if (!url?.startsWith(prefix)) return;
    const path = normalize(join(uploadDir(), url.slice(UPLOAD_URL_PREFIX.length)));
    if (!path.startsWith(join(uploadDir(), "items", business_id) + sep)) return;
    await unlink(path).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== "ENOENT") this.logger.warn(`Gagal menghapus foto lama ${path}: ${err.message}`);
    });
  }
}
