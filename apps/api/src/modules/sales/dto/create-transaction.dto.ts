import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from "class-validator";
import { order_type } from "@bisnismu/db";
import { CreateTransactionItemDto } from "./create-transaction-item.dto";
import { CreateTransactionPaymentDto } from "./create-transaction-payment.dto";

export class CreateTransactionDto {
  // Idempotency key: UUID yang dibuat client sekali per percobaan checkout dan
  // dikirim ulang apa adanya saat retry. Request kedua dengan client_ref yang
  // sama mengembalikan transaksi yang sudah tersimpan, bukan membuat duplikat.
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
  @IsNumber()
  @Min(1)
  guest_count?: number;

  @IsOptional()
  @IsString()
  delivery_address?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  delivery_fee?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  // Kode voucher yang dimasukkan kasir/pelanggan (opsional). Diskon otomatis
  // terjadwal TIDAK perlu disebut di sini — server mengevaluasinya sendiri.
  @IsOptional()
  @IsString()
  voucher_code?: string;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  loyalty_points_to_redeem?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateTransactionItemDto)
  items!: CreateTransactionItemDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateTransactionPaymentDto)
  payments!: CreateTransactionPaymentDto[];
}
