import { IsBoolean, IsISO8601, IsEnum, IsInt, IsNumber, IsOptional, IsPositive, Max, Min } from "class-validator";
import { discount_type } from "@bisnismu/db";

// code tidak bisa diubah setelah dibuat (biar tetap konsisten dengan voucher yang sudah
// diedarkan); usage_count murni terkelola sistem lewat redemption, bukan lewat endpoint ini.
export class UpdateVoucherDto {
  @IsOptional()
  @IsEnum(discount_type)
  discount_type?: discount_type;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999_999_999_999)
  value?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999_999_999_999)
  min_purchase?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(999_999_999_999)
  max_discount?: number | null;

  @IsOptional()
  @IsInt()
  @IsPositive()
  usage_limit?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  per_customer_limit?: number;

  @IsOptional()
  @IsISO8601({ strict: true })
  start_date?: string | null;

  @IsOptional()
  @IsISO8601({ strict: true })
  end_date?: string | null;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
