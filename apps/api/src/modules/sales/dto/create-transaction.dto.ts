import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  MaxLength,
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
  @IsInt()
  @Min(1)
  @Max(1000)
  guest_count?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  delivery_address?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  delivery_fee?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  // Kode voucher yang dimasukkan kasir/pelanggan (opsional). Diskon otomatis
  // terjadwal TIDAK perlu disebut di sini — server mengevaluasinya sendiri.
  @IsOptional()
  @IsString()
  @MaxLength(50)
  voucher_code?: string;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  loyalty_points_to_redeem?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateTransactionItemDto)
  @ArrayMaxSize(500)
  items!: CreateTransactionItemDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateTransactionPaymentDto)
  @ArrayMaxSize(20)
  payments!: CreateTransactionPaymentDto[];
}
