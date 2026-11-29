import { IsNumber, IsOptional, IsPositive, IsUUID, Max, Min } from "class-validator";

export class CreatePriceTierDto {
  @IsOptional()
  @IsUUID()
  variant_id?: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  @Max(99_999_999)
  min_qty!: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  @Max(99_999_999)
  max_qty?: number | null;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999_999_999_999)
  price!: number;
}
