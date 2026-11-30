import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join, normalize, sep } from "node:path";
import { PrismaService } from "../../prisma/prisma.service";
import { detectImageExtension, UPLOAD_URL_PREFIX, uploadDir, type UploadedImage } from "../../common/utils/uploads";
import { ItemService } from "./item.service";

/** Batas ukuran foto produk. Web sudah mengecilkan foto ke ±800px sebelum unggah. */
export const MAX_ITEM_IMAGE_BYTES = 2 * 1024 * 1024;

export { detectImageExtension, type UploadedImage };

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
