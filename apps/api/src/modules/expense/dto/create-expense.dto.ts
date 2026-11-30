import { IsBoolean, IsDateString, IsNumber, IsOptional, IsPositive, IsString, IsUUID } from "class-validator";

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
  description?: string;

  @IsOptional()
  @IsDateString()
  expense_date?: string;

  /** true = sekaligus catat Kas Keluar di laci shift yang sedang terbuka. */
  @IsOptional()
  @IsBoolean()
  paid_from_drawer?: boolean;
}
