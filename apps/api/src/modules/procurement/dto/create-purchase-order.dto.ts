import { Type } from "class-transformer";
import { ArrayMinSize, ArrayUnique, IsArray, IsDateString, IsNumber, IsOptional, IsPositive, IsUUID, ValidateNested } from "class-validator";

export class PurchaseOrderLineDto {
  @IsUUID()
  item_id!: string;

  @IsOptional()
  @IsUUID()
  variant_id?: string;

  @IsNumber()
  @IsPositive()
  quantity_ordered!: number;

  @IsNumber()
  @IsPositive()
  unit_cost!: number;
}

export class CreatePurchaseOrderDto {
  @IsUUID()
  outlet_id!: string;

  @IsOptional()
  @IsUUID()
  supplier_id?: string;

  @IsOptional()
  @IsDateString()
  due_date?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique((line: PurchaseOrderLineDto) => `${line.item_id}:${line.variant_id ?? ""}`)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderLineDto)
  items!: PurchaseOrderLineDto[];
}
