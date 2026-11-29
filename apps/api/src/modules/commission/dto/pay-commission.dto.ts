import { IsNumber, IsPositive, IsUUID } from "class-validator";

export class PayCommissionDto {
  @IsUUID()
  user_id!: string;

  /** Jumlah yang ditampilkan ke pembayar — harus sama dengan saldo terutang saat ini. */
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;
}
