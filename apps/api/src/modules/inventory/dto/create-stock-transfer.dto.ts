import { Type } from "class-transformer";
import { ArrayMinSize, ArrayUnique, IsArray, IsNumber, IsOptional, IsPositive, IsString, IsUUID, MaxLength, ValidateNested, ArrayMaxSize } from "class-validator";

export class StockTransferLineDto {
  @IsUUID()
  item_id!: string;

  @IsOptional()
  @IsUUID()
  variant_id?: string;

  @IsNumber()
  @IsPositive()
  quantity!: number;
}

export class CreateStockTransferDto {
  @IsUUID()
  from_outlet_id!: string;

  @IsUUID()
  to_outlet_id!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((line: StockTransferLineDto) => `${line.item_id}:${line.variant_id ?? ""}`)
  @ValidateNested({ each: true })
  @Type(() => StockTransferLineDto)
  @ArrayMaxSize(500)
  items!: StockTransferLineDto[];
}
