import { Controller, Get, Header, ServiceUnavailableException } from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import { PrismaService } from "../../prisma/prisma.service";

/**
 * Cek hidup tanpa login: dipakai layar aplikasi untuk tahu kapan koneksi ke
 * server kembali (dipanggil berkala selama terputus), dan bisa dipakai
 * healthcheck Docker/monitoring. Tidak membuka data apa pun.
 */
@SkipThrottle()
@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  async check() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException("Database tidak bisa dihubungi");
    }
    return { status: "ok" };
  }
}
