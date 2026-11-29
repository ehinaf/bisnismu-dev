import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, Max, Min, MaxLength, MinLength } from "class-validator";
import { modifier_selection_type } from "@bisnismu/db";

export class UpdateModifierGroupDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsEnum(modifier_selection_type)
  selection_type?: modifier_selection_type;

  @IsOptional()
  @IsBoolean()
  is_required?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  min_select?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  max_select?: number;
}
