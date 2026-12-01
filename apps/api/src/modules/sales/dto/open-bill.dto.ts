import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { order_type } from "@bisnismu/db";
import { CreateTransactionItemDto } from "./create-transaction-item.dto";

export class OpenBillDto {
  // Idempotency key — sama seperti CreateTransactionDto.client_ref.
  @IsOptional()
  @IsUUID()
  client_ref?: string;

  @IsUUID()
  outlet_id!: string;

  @IsOptional()
  @IsUUID()
  customer_id?: string;

  @IsOptional()
  @IsUUID()
  dining_table_id?: string;

  @IsOptional()
  @IsUUID()
  booking_id?: string;

  @IsOptional()
  @IsEnum(order_type)
  order_type?: order_type;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  guest_count?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  // Boleh kosong — buka bill dulu, pesanan menyusul lewat POST /transactions/:id/items
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateTransactionItemDto)
  @ArrayMaxSize(500)
  items?: CreateTransactionItemDto[];
}
