import { IsBoolean, IsNumber, IsOptional, IsPositive, IsString, IsUUID, MaxLength } from "class-validator";

export class CreateReceivablePaymentDto {
  @IsNumber()
  @IsPositive()
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  payment_method?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  // Hanya untuk cicilan tunai: sekaligus dicatat sebagai Kas Masuk di laci outlet_id.
  @IsOptional()
  @IsBoolean()
  paid_to_drawer?: boolean;

  @IsOptional()
  @IsUUID()
  outlet_id?: string;
}
