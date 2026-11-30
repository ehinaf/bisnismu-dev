import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsDateString, IsNumber, IsOptional, IsPositive, IsString, IsUUID, MaxLength, ValidateNested } from "class-validator";

export class PurchaseOrderLineDto {
  @IsUUID()
  item_id!: string;

  @IsOptional()
  @IsUUID()
  variant_id?: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  quantity_ordered!: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  unit_cost!: number;
}

export class CreatePurchaseOrderDto {
  @IsUUID()
  outlet_id!: string;

  @IsOptional()
  @IsUUID()
  supplier_id?: string;

  /** Jatuh tempo pembayaran ke supplier. */
  @IsOptional()
  @IsDateString()
  due_date?: string;

  /** Catatan untuk supplier, ikut di pesan WhatsApp & cetak PO. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ArrayUnique((line: PurchaseOrderLineDto) => `${line.item_id}:${line.variant_id ?? ""}`)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderLineDto)
  items!: PurchaseOrderLineDto[];
}
