import { IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min, ValidateIf, MaxLength } from "class-validator";
import { rounding_mode } from "@bisnismu/db";

/** Harus sama dengan ThemeColor di @bisnismu/types & palet di web globals.css. */
export const THEME_COLORS = ["blue", "teal", "green", "purple", "pink", "graphite"] as const;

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
  enable_preorders?: boolean;

  @IsOptional()
  @IsBoolean()
  receipt_via_whatsapp?: boolean;

  /** Hanya pemilik. Bukan IsOptional: kolomnya wajib terisi, jadi `null` ditolak. */
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(THEME_COLORS, { message: "Warna tema tidak dikenal" })
  theme_color?: (typeof THEME_COLORS)[number];
}
