import { IsNumber, IsUUID, Min } from "class-validator";

export class SetOutletItemPriceDto {
  @IsUUID()
  outlet_id!: string;

  @IsUUID()
  item_id!: string;

  @IsUUID()
  variant_id!: string;

  @IsNumber()
  @Min(0)
  price!: number;
}
