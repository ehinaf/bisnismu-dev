import { Type } from "class-transformer";
import { IsBoolean, IsISO8601, IsEnum, IsNumber, IsObject, IsOptional, IsString, Max, Min, MaxLength, MinLength } from "class-validator";
import { discount_type, discount_scope } from "@bisnismu/db";

export class UpdateDiscountDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsEnum(discount_type)
  discount_type?: discount_type;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999_999_999_999)
  value?: number;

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
