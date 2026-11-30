import { IsDateString, IsString, IsUUID, MaxLength, MinLength } from "class-validator";

/** Satu pembayaran = karyawan + waktu pembayaran (lihat CommissionService.payments). */
export class CancelCommissionPaymentDto {
  @IsUUID()
  user_id!: string;

  @IsDateString()
  paid_at!: string;

  /** Wajib — pembatalan uang yang sudah keluar harus bisa ditelusuri. */
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  reason!: string;
}
