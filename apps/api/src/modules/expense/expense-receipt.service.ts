import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join, normalize, sep } from "node:path";
import { PrismaService } from "../../prisma/prisma.service";
import { detectImageExtension, uploadDir, type UploadedImage } from "../../common/utils/uploads";
import { AUDIT_ACTIONS, writeAuditLog, type AuditActor } from "../../common/audit/audit-log";
import { ExpenseService, snapshot, toResponse } from "./expense.service";

/** Web sudah mengecilkan foto ke ±1600px sebelum unggah. */
export const MAX_RECEIPT_BYTES = 2 * 1024 * 1024;

/** Folder berawalan titik: ditolak penyaji statis /uploads, tetap ikut volume & backup. */
const RECEIPT_DIR = ".receipts";

const CONTENT_TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

@Injectable()
export class ExpenseReceiptService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly expenses: ExpenseService,
  ) {}

  async attach(business_id: string, id: string, file: UploadedImage | undefined, actor: AuditActor) {
    if (!file?.buffer?.length) throw new BadRequestException("Pilih foto nota.");
    if (file.size > MAX_RECEIPT_BYTES) throw new BadRequestException("Ukuran foto maksimal 2 MB.");
    const ext = detectImageExtension(file.buffer);
    if (!ext) throw new BadRequestException("Foto harus berformat JPG, PNG, atau WebP.");
    // Pastikan catatannya milik bisnis ini sebelum menulis apa pun ke disk.
    await this.expenses.findRecord(business_id, id);

    const folder = join(uploadDir(), RECEIPT_DIR, business_id);
    const name = `${randomUUID()}.${ext}`;
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, name), file.buffer);
    try {
      return await this.setReceipt(business_id, id, `${RECEIPT_DIR}/${business_id}/${name}`, actor);
    } catch (err) {
      await unlink(join(folder, name)).catch(() => undefined);
      throw err;
    }
  }

  /** Berkas lama sengaja disimpan: nota adalah bukti, jejaknya ada di audit_logs. */
  remove(business_id: string, id: string, actor: AuditActor) {
    return this.setReceipt(business_id, id, null, actor);
  }

  async read(business_id: string, id: string) {
    const { receipt_url } = await this.expenses.findRecord(business_id, id);
    const folder = join(uploadDir(), RECEIPT_DIR, business_id) + sep;
    const path = receipt_url ? normalize(join(uploadDir(), receipt_url)) : "";
    // Hanya berkas di folder nota bisnis ini (data lama / luar folder diabaikan).
    const buffer = path.startsWith(folder) ? await readFile(path).catch(() => null) : null;
    const ext = buffer && detectImageExtension(buffer);
    if (!buffer || !ext) throw new NotFoundException("Foto nota tidak ditemukan");
    return { buffer, contentType: CONTENT_TYPES[ext] };
  }

  private setReceipt(business_id: string, id: string, receipt_url: string | null, actor: AuditActor) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.expenses.findRecord(business_id, id, tx);
      if (before.receipt_url === receipt_url) return toResponse(before);
      await tx.expense.update({ where: { id, deleted_at: null }, data: { receipt_url } });
      const after = await this.expenses.findRecord(business_id, id, tx);
      await writeAuditLog(tx, {
        businessId: business_id,
        userId: actor.userId,
        action: AUDIT_ACTIONS.UPDATE_EXPENSE,
        entityType: "expense",
        entityId: id,
        oldValue: snapshot(before),
        newValue: snapshot(after),
        ip: actor.ip,
      });
      return toResponse(after);
    });
  }
}
