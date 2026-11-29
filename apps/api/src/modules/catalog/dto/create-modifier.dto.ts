import { IsNumber, IsOptional, IsPositive, IsString, IsUUID, Max, MaxLength, Min, MinLength } from "class-validator";

export class CreateModifierDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-999_999_999_999)
  @Max(999_999_999_999)
  price_adjustment?: number;

  // Modifier bisa mengurangi stok bahan sendiri (mis. topping keju) — independen
  // dari mekanisme stok item induknya (track_stock/use_recipe/bundle).
  @IsOptional()
  @IsUUID()
  ingredient_item_id?: string | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @IsPositive()
  @Max(99_999_999)
  ingredient_qty?: number | null;
}
