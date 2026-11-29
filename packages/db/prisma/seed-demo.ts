// Data dummy dua toko UMKM: laundry & bengkel motor. Aman dijalankan ulang (toko yang
// sudah ada dilewati) dan tidak menyentuh data bisnis lain.
//   pnpm db:seed:demo
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { bengkel } from "./demo/bengkel";
import { seedBusiness } from "./demo/engine";
import { laundry } from "./demo/laundry";

async function main() {
  // Akun demo memakai password yang tercantum di repo.
  if (process.env.NODE_ENV === "production") throw new Error("Seed demo tidak boleh dijalankan di produksi.");

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    for (const spec of [laundry, bengkel]) await seedBusiness(prisma, spec);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
