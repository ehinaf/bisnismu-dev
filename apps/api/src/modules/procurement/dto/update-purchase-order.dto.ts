import { Type } from "class-transformer";
import { ArrayMinSize, ArrayUnique, IsArray, IsDateString, IsNumber, IsOptional, IsPositive, IsUUID, ValidateNested } from "class-validator";

export class PurchaseOrderReceiveLineDto {
  @IsUUID()
  id!: string;

  @IsNumber()
  @IsPositive()
  quantity!: number;
}

export class ReceivePurchaseOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((line: PurchaseOrderReceiveLineDto) => line.id)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderReceiveLineDto)
  items!: Array<PurchaseOrderReceiveLineDto & { id: string }>;
}

export class UpdatePurchaseOrderDto {
  @IsOptional()
  @IsDateString()
  due_date?: string | null;
}
