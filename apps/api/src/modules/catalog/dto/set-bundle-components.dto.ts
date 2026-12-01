import { Type } from "class-transformer";
import { ArrayUnique, IsArray, IsNumber, IsOptional, IsPositive, IsUUID, ValidateNested, ArrayMaxSize } from "class-validator";

export class BundleComponentDto {
  @IsUUID()
  component_item_id!: string;

  @IsOptional()
  @IsUUID()
  variant_id?: string | null;

  @IsNumber()
  @IsPositive()
  quantity!: number;
}

export class SetBundleComponentsDto {
  @IsArray()
  @ArrayUnique((line: BundleComponentDto) => `${line.component_item_id}:${line.variant_id ?? ""}`)
  @ValidateNested({ each: true })
  @Type(() => BundleComponentDto)
  @ArrayMaxSize(200)
  components!: BundleComponentDto[];
}
