import { IsNumber, IsOptional, IsPositive, IsString, MaxLength } from "class-validator";

// Pratinjau total open bill bila ditutup SEKARANG (diskon otomatis dievaluasi
// pada saat ini, sama seperti POST /transactions/:id/close).
export class QuoteBillDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  voucher_code?: string;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  loyalty_points_to_redeem?: number;
}
