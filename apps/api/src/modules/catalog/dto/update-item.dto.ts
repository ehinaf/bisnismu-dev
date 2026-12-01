import { IsBoolean, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, Min, MaxLength, MinLength } from "class-validator";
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
  @MaxLength(2000)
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
  @MaxLength(500)
  image_url?: string;

  /** Lama pengerjaan jasa (menit), untuk perkiraan jadwal booking; null = tidak diisi. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(525600)
  duration_minutes?: number | null;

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
