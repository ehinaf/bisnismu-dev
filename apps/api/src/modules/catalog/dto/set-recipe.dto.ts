import { Type } from "class-transformer";
import { ArrayUnique, IsArray, IsNumber, IsOptional, IsPositive, IsUUID, ValidateNested, ArrayMaxSize } from "class-validator";

export class RecipeLineDto {
  @IsUUID()
  ingredient_item_id!: string;

  @IsOptional()
  @IsUUID()
  variant_id?: string | null;

  @IsNumber()
  @IsPositive()
  quantity_used!: number;
}

export class SetRecipeDto {
  @IsArray()
  @ArrayUnique((line: RecipeLineDto) => `${line.ingredient_item_id}:${line.variant_id ?? ""}`)
  @ValidateNested({ each: true })
  @Type(() => RecipeLineDto)
  @ArrayMaxSize(200)
  lines!: RecipeLineDto[];
}
