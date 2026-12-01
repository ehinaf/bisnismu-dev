import { IsBoolean, IsDateString, IsNumber, IsOptional, IsPositive, IsString, IsUUID, MaxLength } from "class-validator";

export class CreateExpenseDto {
  @IsOptional()
  @IsUUID()
  outlet_id?: string;

  @IsOptional()
  @IsUUID()
  category_id?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsDateString()
  expense_date?: string;

  /** true = sekaligus catat Kas Keluar di laci shift yang sedang terbuka. */
  @IsOptional()
  @IsBoolean()
  paid_from_drawer?: boolean;
}
