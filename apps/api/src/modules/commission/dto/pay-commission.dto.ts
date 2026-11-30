import { IsBoolean, IsNumber, IsOptional, IsPositive, IsUUID } from "class-validator";

export class PayCommissionDto {
  @IsUUID()
  user_id!: string;

  /** Jumlah yang ditampilkan ke pembayar — harus sama dengan saldo terutang saat ini. */
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  /** Outlet yang membayar — tempat pengeluarannya dicatat. */
  @IsUUID()
  outlet_id!: string;

  /** true = sekaligus catat Kas Keluar di laci shift yang sedang terbuka. */
  @IsOptional()
  @IsBoolean()
  paid_from_drawer?: boolean;
}
