import { Type } from "class-transformer";
import { IsBoolean, IsISO8601, IsEnum, IsNumber, IsObject, IsOptional, IsString, Max, Min, MaxLength, MinLength } from "class-validator";
import { discount_type, discount_scope } from "@bisnismu/db";

// conditions (JSONB, bebas bentuk sesuai scope):
// { category_ids?: string[], item_ids?: string[], min_amount?: number,
//   days_of_week?: number[] (0=Minggu..6=Sabtu), hour_start?: "HH:MM", hour_end?: "HH:MM" }
export class CreateDiscountDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @IsEnum(discount_type)
  discount_type!: discount_type;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999_999_999_999)
  value!: number;

  @IsOptional()
  @IsEnum(discount_scope)
  scope?: discount_scope;

  @IsOptional()
  @IsObject()
  @Type(() => Object)
  conditions?: Record<string, unknown>;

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
