import { Type } from "class-transformer";
import { ArrayMinSize, ArrayUnique, IsArray, IsNumber, IsUUID, Min, ValidateNested, ArrayMaxSize } from "class-validator";

export class StockOpnameCountDto {
  @IsUUID()
  id!: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  counted_qty!: number;
}

export class UpdateStockOpnameDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((line: StockOpnameCountDto) => line.id)
  @ValidateNested({ each: true })
  @Type(() => StockOpnameCountDto)
  @ArrayMaxSize(10000)
  items!: StockOpnameCountDto[];
}
