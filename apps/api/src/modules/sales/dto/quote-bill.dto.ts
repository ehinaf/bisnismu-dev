import { IsNumber, IsOptional, IsPositive, IsString, IsUUID, MaxLength } from "class-validator";

// Pratinjau total open bill bila ditutup SEKARANG (diskon otomatis dievaluasi
// pada saat ini, sama seperti POST /transactions/:id/close).
export class QuoteBillDto {
  // Hanya untuk order yang belum punya pelanggan.
  @IsOptional()
  @IsUUID()
  customer_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  voucher_code?: string;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  loyalty_points_to_redeem?: number;
}
