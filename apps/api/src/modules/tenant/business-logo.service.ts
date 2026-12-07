import { BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join, normalize, sep } from "node:path";
import { PrismaService } from "../../prisma/prisma.service";
import { detectImageExtension, UPLOAD_URL_PREFIX, uploadDir, type UploadedImage } from "../../common/utils/uploads";

/** Batas ukuran logo usaha. Web sudah mengecilkan gambar sebelum unggah. */
export const MAX_LOGO_BYTES = 1024 * 1024;

/** Logo usaha untuk faktur & dokumen cetak; disimpan di business_settings.logo_url. */
@Injectable()
export class BusinessLogoService {
  private readonly logger = new Logger(BusinessLogoService.name);

  constructor(private readonly prisma: PrismaService) {}

  async upload(business_id: string, file: UploadedImage | undefined) {
    if (!file?.buffer?.length) throw new BadRequestException("Pilih gambar logo.");
    if (file.size > MAX_LOGO_BYTES) throw new BadRequestException("Ukuran logo maksimal 1 MB.");
    const ext = detectImageExtension(file.buffer);
    if (!ext) throw new BadRequestException("Logo harus berformat JPG, PNG, atau WebP.");

    const existing = await this.settings(business_id);
    const relative = join("logos", business_id, `${randomUUID()}.${ext}`);
    const target = join(uploadDir(), relative);
    await mkdir(join(uploadDir(), "logos", business_id), { recursive: true });
    await writeFile(target, file.buffer);

    try {
      const logo_url = `${UPLOAD_URL_PREFIX}${relative.split(sep).join("/")}`;
      await this.prisma.businessSetting.update({ where: { business_id }, data: { logo_url } });
      await this.removeFile(existing.logo_url, business_id);
      return { logo_url };
    } catch (err) {
      await unlink(target).catch(() => undefined);
      throw err;
    }
  }

  async remove(business_id: string) {
    const existing = await this.settings(business_id);
    await this.prisma.businessSetting.update({ where: { business_id }, data: { logo_url: null } });
    await this.removeFile(existing.logo_url, business_id);
    return { logo_url: null };
  }

  private async settings(business_id: string) {
    const settings = await this.prisma.businessSetting.findFirst({ where: { business_id }, select: { logo_url: true } });
    if (!settings) throw new NotFoundException("Business settings tidak ditemukan");
    return settings;
  }

  /** Hapus berkas logo lama milik bisnis ini; URL eksternal / milik bisnis lain dibiarkan. */
  private async removeFile(url: string | null, business_id: string) {
    const prefix = `${UPLOAD_URL_PREFIX}logos/${business_id}/`;
    if (!url?.startsWith(prefix)) return;
    const path = normalize(join(uploadDir(), url.slice(UPLOAD_URL_PREFIX.length)));
    if (!path.startsWith(join(uploadDir(), "logos", business_id) + sep)) return;
    await unlink(path).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== "ENOENT") this.logger.warn(`Gagal menghapus logo lama ${path}: ${err.message}`);
    });
  }
}
