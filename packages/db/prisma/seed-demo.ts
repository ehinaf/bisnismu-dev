// Data dummy toko UMKM: laundry, bengkel motor, toko sembako, toko pakaian, catering, kafe, toko komputer. Aman dijalankan
// ulang (toko yang sudah ada dilewati) dan tidak menyentuh data bisnis lain.
//   pnpm db:seed:demo                    semua toko
//   pnpm db:seed:demo sembako pakaian    hanya toko tertentu
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { bengkel } from "./demo/bengkel";
import { catering } from "./demo/catering";
import { kafe } from "./demo/kafe";
import { komputer } from "./demo/komputer";
import { seedBusiness } from "./demo/engine";
import { laundry } from "./demo/laundry";
import { pakaian } from "./demo/pakaian";
import { sembako } from "./demo/sembako";

const SHOPS = { laundry, bengkel, sembako, pakaian, catering, kafe, komputer };

async function main() {
  // Akun demo memakai password yang tercantum di repo.
  if (process.env.NODE_ENV === "production") throw new Error("Seed demo tidak boleh dijalankan di produksi.");

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    const picked = process.argv.slice(2);
    const unknown = picked.filter((name) => !(name in SHOPS));
    if (unknown.length) throw new Error(`Toko tidak dikenal: ${unknown.join(", ")} (pilihan: ${Object.keys(SHOPS).join(", ")})`);
    const names = (picked.length ? picked : Object.keys(SHOPS)) as (keyof typeof SHOPS)[];
    for (const name of names) await seedBusiness(prisma, SHOPS[name]);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
