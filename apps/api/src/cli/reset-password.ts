/**
 * Buat password sementara untuk satu akun.
 *   Docker : docker compose exec api node dist/cli/reset-password.js email@usaha.com
 *   Dev    : pnpm --filter @bisnismu/api reset-password email@usaha.com
 */
import "dotenv/config";
import { PrismaService } from "../prisma/prisma.service";
import { resetPassword } from "../modules/auth/reset-password";

async function main() {
  const email = process.argv[2];
  if (!email || process.argv.length > 3) throw new Error("Pakai: reset-password <email>");
  const prisma = new PrismaService();
  try {
    const result = await resetPassword(prisma, email);
    process.stdout.write(
      [
        `Akun     : ${result.name} (${result.role}) — ${result.business}`,
        `Password : ${result.password}`,
        "Semua sesi lama dicabut. Masuk dengan password ini, lalu ganti lewat menu akun → Ganti password.",
        "",
      ].join("\n"),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
