import { IsDateString, IsNumber, IsOptional, IsPositive, IsString, IsUUID } from "class-validator";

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
  description?: string;

  @IsOptional()
  @IsDateString()
  expense_date?: string;

  @IsOptional()
  @IsString()
  receipt_url?: string;
}
