import { IsBoolean, IsISO8601, IsEnum, IsInt, IsNumber, IsOptional, IsPositive, IsString, Max, Min, Matches, MaxLength, MinLength } from "class-validator";
import { discount_type } from "@bisnismu/db";

export class CreateVoucherDto {
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  @Matches(/^\s*[A-Za-z0-9_-]+\s*$/, { message: "Kode voucher hanya boleh huruf, angka, - dan _" })
  code!: string;

  @IsEnum(discount_type)
  discount_type!: discount_type;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999_999_999_999)
  value!: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999_999_999_999)
  min_purchase?: number;

  // Batas maksimal potongan — hanya berarti untuk discount_type='percentage'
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
