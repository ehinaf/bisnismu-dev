import { IsBoolean, IsNumber, IsOptional, IsPositive, IsString, IsUUID, MaxLength } from "class-validator";

export class CreateTransactionPaymentDto {
  @IsUUID()
  payment_channel_id!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference_number?: string;

  // TRUE = porsi ini dibayar sebagai kasbon/piutang, bukan uang tunai diterima sekarang.
  @IsOptional()
  @IsBoolean()
  is_receivable?: boolean;
}
