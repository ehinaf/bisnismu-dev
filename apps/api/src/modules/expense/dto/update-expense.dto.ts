import { IsDateString, IsNumber, IsOptional, IsPositive, IsString, IsUUID, MaxLength } from "class-validator";

export class UpdateExpenseDto {
  @IsOptional()
  @IsUUID()
  outlet_id?: string;

  /** null = lepaskan kategori. */
  @IsOptional()
  @IsUUID()
  category_id?: string | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsDateString()
  expense_date?: string;
}
