import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, Min, ValidateIf, MaxLength } from "class-validator";
import { rounding_mode } from "@bisnismu/db";

export class UpdateBusinessSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  receipt_header?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  receipt_footer?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  logo_url?: string;

  @IsOptional()
  @IsUUID()
  default_tax_id?: string;

  @IsOptional()
  @IsEnum(rounding_mode)
  rounding?: rounding_mode;

  @IsOptional()
  @IsBoolean()
  low_stock_alert?: boolean;

  @IsOptional()
  @IsBoolean()
  enable_tables?: boolean;

  @IsOptional()
  @IsBoolean()
  enable_bookings?: boolean;

  @IsOptional()
  @IsBoolean()
  enable_kasbon?: boolean;

  // Bukan IsOptional: kolomnya wajib terisi, jadi `null` harus ditolak.
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(365)
  kasbon_due_days?: number;

  @IsOptional()
  @IsBoolean()
  enable_loyalty?: boolean;

  @IsOptional()
  @IsBoolean()
  enable_commission?: boolean;

  @IsOptional()
  @IsBoolean()
  receipt_via_whatsapp?: boolean;
}
