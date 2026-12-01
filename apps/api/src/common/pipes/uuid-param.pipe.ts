import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from "@nestjs/common";

// Nama parameter alamat yang berisi kunci database: ":id", ":outletId", ":tierId", dst.
const ID_PARAM = /^id$|Id$/;
// Bentuk yang diterima Postgres/Prisma; versi UUID sengaja tidak diperiksa.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Dipasang global: ID salah format ditolak 400 sebelum sampai ke Prisma, yang
 * akan melemparnya sebagai error 500. Semua kunci utama di skema bertipe UUID,
 * jadi rute baru terlindungi selama nama parameternya "id" atau berakhiran "Id".
 */
@Injectable()
export class UuidParamPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    if (metadata.type !== "param" || !metadata.data || !ID_PARAM.test(metadata.data)) return value;
    if (typeof value !== "string" || !UUID.test(value)) throw new BadRequestException("ID tidak valid");
    return value;
  }
}
