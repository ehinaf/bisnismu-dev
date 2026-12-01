import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsNumber, IsOptional, IsPositive, IsString, IsUUID, ValidateNested, MaxLength } from "class-validator";
import { CreateTransactionPaymentDto } from "./create-transaction-payment.dto";

/** Pengerja untuk baris bill yang belum punya — dipilih saat membayar order yang ditahan. */
export class BillItemStaffDto {
  @IsUUID()
  item_id!: string;

  @IsUUID()
  staff_id!: string;
}

export class CloseBillDto {
  // Hanya untuk order yang belum punya pelanggan.
  @IsOptional()
  @IsUUID()
  customer_id?: string;

  // Kode voucher (opsional) — diskon otomatis terjadwal dievaluasi otomatis
  // di sisi server terhadap subtotal bill saat ditutup, tidak perlu disebut.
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
  @Type(() => CreateTransactionPaymentDto)
  @ArrayMaxSize(20)
  payments!: CreateTransactionPaymentDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => BillItemStaffDto)
  item_staff?: BillItemStaffDto[];
}
