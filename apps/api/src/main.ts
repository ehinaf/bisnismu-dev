import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";
import { parseTrustProxy } from "./common/utils/trust-proxy";
import { UuidParamPipe } from "./common/pipes/uuid-param.pipe";
import { securityHeaders } from "./common/utils/security-headers";
import { UPLOAD_URL_PREFIX, uploadDir } from "./common/utils/uploads";

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Di balik Caddy / Cloudflare Tunnel: IP klien asli untuk throttle & audit.
  const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
  if (trustProxy !== undefined) app.set("trust proxy", trustProxy);
  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(",") ?? "http://localhost:3000",
    credentials: true,
  });
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(cookieParser());
  // Impor produk mengirim sampai 1000 baris sekaligus (± 200 KB) — default Express 100 KB.
  app.useBodyParser("json", { limit: "1mb" });
  // Foto produk. Nama berkas acak (UUID) & tidak pernah ditimpa → aman di-cache lama.
  // `dotfiles: "deny"` juga menutup folder privat (.receipts) — nota hanya lewat API ber-login.
  app.useStaticAssets(uploadDir(), {
    prefix: UPLOAD_URL_PREFIX,
    index: false,
    dotfiles: "deny",
    fallthrough: false,
    immutable: true,
    maxAge: "365d",
    setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
  });
  app.useGlobalPipes(
    // ID di alamat yang salah format → 400, bukan 500 dari Prisma.
    new UuidParamPipe(),
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  const port = process.env.PORT ?? 3001;
  await app.listen(port);
}

bootstrap();
