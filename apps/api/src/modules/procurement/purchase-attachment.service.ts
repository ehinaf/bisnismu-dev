import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join, normalize, sep } from "node:path";
import { PrismaService } from "../../prisma/prisma.service";
import { detectImageExtension, uploadDir, type UploadedImage } from "../../common/utils/uploads";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";

/** Web sudah mengecilkan foto ke ±1600px sebelum unggah. */
export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
/** Batas lampiran aktif per PO — cukup untuk nota beberapa kali kirim. */
const MAX_PER_ORDER = 10;
/** Folder berawalan titik: ditolak penyaji statis /uploads, tetap ikut volume & backup. */
const FOLDER = ".purchase-files";
const CONTENT_TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

const SELECT = { id: true, created_at: true, creator: { select: { id: true, name: true } } } as const;

/** Foto nota/faktur supplier untuk PO. Berisi data keuangan: tidak disajikan statis. */
@Injectable()
export class PurchaseAttachmentService {
  constructor(private readonly prisma: PrismaService) {}

  /** `incomingOnly`: kasir/staf hanya boleh melampirkan ke PO yang sedang ditunggu. */
  async attach(businessId: string, orderId: string, file: UploadedImage | undefined, actor: AuditActor, incomingOnly = false) {
    if (!file?.buffer?.length) throw new BadRequestException("Pilih foto nota.");
    if (file.size > MAX_ATTACHMENT_BYTES) throw new BadRequestException("Ukuran foto maksimal 2 MB.");
    const ext = detectImageExtension(file.buffer);
    if (!ext) throw new BadRequestException("Foto harus berformat JPG, PNG, atau WebP.");
    // Pastikan PO milik bisnis ini sebelum menulis apa pun ke disk.
    const order = await this.findOrder(businessId, orderId);
    if (incomingOnly && order.status !== "ordered" && order.status !== "partially_received") {
      throw new BadRequestException("Foto nota hanya bisa dilampirkan ke PO yang sedang ditunggu.");
    }
    const count = await this.prisma.purchaseOrderAttachment.count({ where: { purchase_order_id: orderId, deleted_at: null } });
    if (count >= MAX_PER_ORDER) throw new BadRequestException(`Maksimal ${MAX_PER_ORDER} foto per PO. Hapus foto lama dulu.`);

    const folder = join(uploadDir(), FOLDER, businessId);
    const name = `${randomUUID()}.${ext}`;
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, name), file.buffer);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const attachment = await tx.purchaseOrderAttachment.create({
          data: {
            business_id: businessId,
            purchase_order_id: orderId,
            file_path: `${FOLDER}/${businessId}/${name}`,
            created_by: actor.userId,
          },
          select: SELECT,
        });
        await writeAuditLog(tx, {
          businessId,
          userId: actor.userId,
          action: AUDIT_ACTIONS.UPDATE_PURCHASE_ORDER,
          entityType: "purchase_order",
          entityId: orderId,
          newValue: { attachment_added: attachment.id },
          ip: actor.ip,
        });
        return attachment;
      });
    } catch (err) {
      await unlink(join(folder, name)).catch(() => undefined);
      throw err;
    }
  }

  /** Berkas sengaja disimpan: nota adalah bukti, jejaknya ada di audit_logs. */
  async remove(businessId: string, orderId: string, attachmentId: string, actor: AuditActor) {
    await this.findAttachment(businessId, orderId, attachmentId);
    return this.prisma.$transaction(async (tx) => {
      await tx.purchaseOrderAttachment.update({ where: { id: attachmentId }, data: { deleted_at: new Date() } });
      await writeAuditLog(tx, {
        businessId,
        userId: actor.userId,
        action: AUDIT_ACTIONS.UPDATE_PURCHASE_ORDER,
        entityType: "purchase_order",
        entityId: orderId,
        oldValue: { attachment_removed: attachmentId },
        ip: actor.ip,
      });
      return { id: attachmentId };
    });
  }

  async read(businessId: string, orderId: string, attachmentId: string) {
    const attachment = await this.findAttachment(businessId, orderId, attachmentId);
    const folder = join(uploadDir(), FOLDER, businessId) + sep;
    const path = normalize(join(uploadDir(), attachment.file_path));
    // Hanya berkas di folder lampiran bisnis ini.
    const buffer = path.startsWith(folder) ? await readFile(path).catch(() => null) : null;
    const ext = buffer && detectImageExtension(buffer);
    if (!buffer || !ext) throw new NotFoundException("Foto nota tidak ditemukan");
    return { buffer, contentType: CONTENT_TYPES[ext] };
  }

  private async findOrder(businessId: string, orderId: string) {
    const order = await this.prisma.purchaseOrder.findFirst({ where: { id: orderId, business_id: businessId }, select: { id: true, status: true } });
    if (!order) throw new NotFoundException("Purchase order tidak ditemukan");
    return order;
  }

  private async findAttachment(businessId: string, orderId: string, attachmentId: string) {
    const attachment = await this.prisma.purchaseOrderAttachment.findFirst({
      where: { id: attachmentId, purchase_order_id: orderId, business_id: businessId, deleted_at: null },
    });
    if (!attachment) throw new NotFoundException("Foto nota tidak ditemukan");
    return attachment;
  }
}
