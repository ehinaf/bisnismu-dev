import { IsBoolean, IsEnum, IsIn, IsNumber, IsOptional, IsString, IsUUID, Min, MaxLength, MinLength } from "class-validator";
import { item_type, pricing_type } from "@bisnismu/db";

export class UpdateItemDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @IsUUID()
  category_id?: string;

  @IsOptional()
  @IsUUID()
  unit_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  sku?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  barcode?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(item_type)
  item_type?: item_type;

  @IsOptional()
  @IsEnum(pricing_type)
  pricing_type?: pricing_type;

  @IsOptional()
  @IsNumber()
  @Min(0)
  base_price?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  cost_price?: number;

  @IsOptional()
  @IsBoolean()
  track_stock?: boolean;

  @IsOptional()
  @IsBoolean()
  use_recipe?: boolean;

  @IsOptional()
  @IsString()
  image_url?: string;

  /** null = produk tanpa komisi. */
  @IsOptional()
  @IsIn(["percentage", "fixed"])
  commission_type?: "percentage" | "fixed" | null;

  /** Persen (0–100) atau rupiah per unit, sesuai commission_type. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  commission_value?: number;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
