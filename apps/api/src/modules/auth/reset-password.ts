import { randomBytes } from "node:crypto";
import * as argon2 from "argon2";
import type { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTIONS, writeAuditLog } from "../../common/audit/audit-log";
import { emailEquals } from "../../common/utils/email";

/**
 * Jalan pemulihan saat password terlupa dan tidak ada yang bisa menggantinya
 * dari aplikasi (pemilik usaha). Hanya dipanggil dari CLI di server — tidak ada
 * endpoint-nya. Password sementara dibuat acak di sini, bukan diketik di
 * perintah, supaya tidak tertinggal di riwayat shell.
 */
export async function resetPassword(prisma: PrismaService, email: string) {
  const user = await prisma.user.findFirst({
    where: { email: emailEquals(email), deleted_at: null },
    include: { business: { select: { name: true } } },
  });
  if (!user) throw new Error(`Tidak ada akun dengan email ${email}`);
  if (!user.is_active) throw new Error("Akun ini nonaktif — aktifkan dulu lewat Pengaturan → Pengguna & Izin");

  const password = randomBytes(12).toString("base64url");
  const password_hash = await argon2.hash(password, { type: argon2.argon2id });
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { password_hash } });
    await tx.refreshToken.updateMany({ where: { user_id: user.id, revoked_at: null }, data: { revoked_at: new Date() } });
    // Pelaku tidak diketahui aplikasi (orang yang punya akses server).
    await writeAuditLog(tx, {
      businessId: user.business_id,
      userId: null,
      action: AUDIT_ACTIONS.RESET_PASSWORD,
      entityType: "user",
      entityId: user.id,
    });
  });
  return { password, name: user.name, role: user.role, business: user.business.name };
}
