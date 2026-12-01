import { Type } from "class-transformer";
import { ArrayMinSize, IsArray, ValidateNested, ArrayMaxSize } from "class-validator";
import { CreateTransactionItemDto } from "./create-transaction-item.dto";

export class AddBillItemsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateTransactionItemDto)
  @ArrayMaxSize(500)
  items!: CreateTransactionItemDto[];
}
