/** Reset password dari server — butuh Postgres nyata (`pnpm test:integration`). */
import * as argon2 from "argon2";
import { PrismaService } from "../../prisma/prisma.service";
import { resetPassword } from "./reset-password";

describe("resetPassword (integration)", () => {
  let prisma: PrismaService;
  let businessId: string;
  const email = `owner-reset-${Date.now()}@integration.test`;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    businessId = (await prisma.business.create({ data: { name: `Reset ${Date.now()}` } })).id;
  });

  afterAll(async () => {
    await prisma.business.delete({ where: { id: businessId } });
    await prisma.$disconnect();
  });

  it("password acak baru, sesi dicabut, tercatat tanpa menyimpan password; email tak dikenal & akun nonaktif ditolak", async () => {
    const user = await prisma.user.create({
      data: { business_id: businessId, name: "Pemilik", email, password_hash: await argon2.hash("password-lupa"), role: "owner" },
    });
    await prisma.refreshToken.create({
      data: { user_id: user.id, family_id: user.id, token_hash: `reset-${user.id}`, expires_at: new Date(Date.now() + 60_000) },
    });

    const result = await resetPassword(prisma, email.toUpperCase());

    expect(result).toMatchObject({ name: "Pemilik", role: "owner" });
    expect(result.password.length).toBeGreaterThanOrEqual(16);
    const saved = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    await expect(argon2.verify(saved.password_hash, result.password)).resolves.toBe(true);
    await expect(prisma.refreshToken.count({ where: { user_id: user.id, revoked_at: null } })).resolves.toBe(0);
    const logs = await prisma.auditLog.findMany({ where: { business_id: businessId, action: "reset_password" } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ user_id: null, entity_id: user.id });
    expect(JSON.stringify(logs)).not.toContain(result.password);

    await expect(resetPassword(prisma, "tidak-ada@integration.test")).rejects.toThrow("Tidak ada akun");
    await prisma.user.update({ where: { id: user.id }, data: { is_active: false } });
    await expect(resetPassword(prisma, email)).rejects.toThrow("nonaktif");
  });
});
