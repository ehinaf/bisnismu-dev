import { Transform } from "class-transformer";
import { IsEmail, IsOptional, IsString, IsTimeZone, MaxLength } from "class-validator";

export class UpdateBusinessDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  business_type?: string;

  // Email usaha (kop faktur). String kosong = hapus.
  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim().toLowerCase() || null : value))
  @IsEmail()
  @MaxLength(150)
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  currency?: string;

  // Zona waktu IANA (Asia/Jakarta, Asia/Makassar, Asia/Jayapura) — dipakai untuk
  // tanggal nomor struk, jadwal promo, dan batas hari laporan. Singkatan "WIB" ditolak.
  @IsOptional()
  @IsTimeZone()
  @MaxLength(50)
  timezone?: string;
}
